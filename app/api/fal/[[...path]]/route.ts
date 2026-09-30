import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isFalProxyTargetAllowed, isFalModelTarget } from "@/lib/fal/proxyAllowlist";
import { consumeRateLimit } from "@/lib/ratelimit";
import { estimateCostForFalTarget } from "@/lib/engine/adapters";
import { readUserCapInputs } from "@/lib/usage/enforce";
import { releaseSpend, reserveSpend, settleSpend } from "@/lib/usage/ledger";
import { canUseApp } from "@/lib/access";
import { logEvent } from "@/lib/events";

const TARGET_HEADER = "x-fal-target-url";

const DRAFT_MAX_PIXELS = 1024 * 1024;

// Free-tier gate. Aligns with the FE draft/final split:
//  - Nano Banana Pro sends a `resolution` tier (1K/2K/4K) -> draft allows only 1K.
//  - Seedream sends `image_size` (named preset or WxH) -> block when it exceeds the draft cap.
function resolutionOk(body: unknown): boolean {
  if ((process.env.MAX_RESOLUTION ?? "draft") === "final") return true;
  const b = (body ?? {}) as { image_size?: unknown; resolution?: unknown };

  // Nano Banana Pro resolution tiers: anything above 1K is a paid/final render.
  if (typeof b.resolution === "string") {
    const tier = b.resolution.toUpperCase();
    if (tier === "2K" || tier === "4K") return false;
  }

  // Seedream named high-res presets: block final-quality outputs on free tier.
  if (typeof b.image_size === "string") {
    if (b.image_size === "auto_4K" || b.image_size === "auto_2K") return false;
    const m = b.image_size.match(/(\d+)x(\d+)/);
    if (m) return Number(m[1]) * Number(m[2]) <= DRAFT_MAX_PIXELS;
  }
  return true;
}

/** fal's queue submit answers `{ request_id, ... }`; attach it to the reservation for audit. */
function requestIdFrom(text: string): string | null {
  try {
    const id = (JSON.parse(text) as { request_id?: unknown }).request_id;
    return typeof id === "string" && id.length > 0 && id.length <= 200 ? id : null;
  } catch {
    return null;
  }
}

async function handler(req: NextRequest) {
  // 1. require auth + a verified email (no spend before email verification — blocks scripted
  //    signup-and-burn where 1000 throwaway addresses each torch the per-user cap)
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (req.method !== "GET" && !user.email_confirmed_at)
    return NextResponse.json({ error: "email_not_verified" }, { status: 403 });

  const service = createServiceClient();

  // 2. rate limit — only gate new submissions (POST/PUT), not status polls (GET)
  if (req.method !== "GET" && !(await consumeRateLimit(`${user.id}:fal`, Number(process.env.RATE_LIMIT_PER_MIN ?? 10))))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  // 3. allowlist the fal target
  const target = req.headers.get(TARGET_HEADER);
  if (!isFalProxyTargetAllowed(target)) {
    console.error("[fal-proxy] forbidden_target:", target ?? "(header missing)");
    return NextResponse.json({ error: "forbidden_target" }, { status: 403 });
  }

  // 4. invite-only: unapproved users can't submit anything, even by calling the API directly.
  if (req.method === "POST") {
    const access = await readUserCapInputs(supabase, user.id);
    if (!canUseApp({ email: user.email, tier: access.tier, approved: access.approved })) {
      return NextResponse.json({ error: "not_approved" }, { status: 403 });
    }
  }

  // 5. resolution cap (free tier) — before any money is reserved.
  let body: string | undefined;
  if (req.method !== "GET") {
    const json = await req.json().catch(() => ({}));
    if (!resolutionOk(json))
      return NextResponse.json({ error: "resolution_exceeded" }, { status: 403 });
    body = JSON.stringify(json);
  }

  // 6. reserve the model's cost BEFORE forwarding. spend_reserve checks `spent + cost <= cap` and
  //    books it in one critical section, so a Compare run's parallel submits can't all squeeze
  //    through on the same pre-run total. Only billable model submits reserve — REST plumbing
  //    (token, storage upload) and status polls cost nothing.
  let reservationId: string | null = null;
  if (req.method === "POST" && isFalModelTarget(target)) {
    const reservation = await reserveSpend(service, {
      userId: user.id,
      kind: "fal",
      costUsd: estimateCostForFalTarget(target),
      target,
    });
    if (!reservation.ok) {
      await logEvent(service, {
        userId: user.id,
        type: "spend_rejected",
        payload: { reason: reservation.reason, spent: reservation.spentUsd, cap: reservation.capUsd, cost: reservation.costUsd },
      });
      return NextResponse.json(
        {
          error: reservation.reason,
          spent: reservation.spentUsd,
          cap: reservation.capUsd,
          cost: reservation.costUsd,
          resetsAt: reservation.resetsAt,
        },
        { status: 402 },
      );
    }
    reservationId = reservation.id;
  }

  // 7. inject key + forward; pass through fal-specific control headers from the SDK
  const FAL_PASSTHROUGH_HEADERS = [
    "x-fal-request-timeout",
    "x-fal-request-timeout-type",
    "x-fal-queue-priority",
    "x-fal-runner-hint",
    "x-fal-object-lifecycle",
  ];
  const extraHeaders: Record<string, string> = {};
  for (const h of FAL_PASSTHROUGH_HEADERS) {
    const v = req.headers.get(h);
    if (v) extraHeaders[h] = v;
  }

  let falRes: Response;
  let text: string;
  try {
    falRes = await fetch(target, {
      method: req.method,
      headers: { Authorization: `Key ${process.env.FAL_KEY}`, "Content-Type": "application/json", ...extraHeaders },
      body,
    });
    text = await falRes.text();
  } catch (e) {
    // Network interruption between us and fal: the job never started, so nothing is owed.
    if (reservationId) await releaseSpend(service, reservationId);
    await logEvent(service, {
      userId: user.id,
      type: "generate_failed",
      payload: { provider: "fal", cost_usd: 0, status: 0, failure_reason: e instanceof Error ? e.message : "fetch_failed", target },
    });
    return NextResponse.json({ error: "upstream_unreachable" }, { status: 502 });
  }

  // A. Settle the reservation. fal accepted → it stands (with fal's request id for audit and
  //    reconciliation); fal refused → release it, the user isn't charged for a job that never ran.
  if (reservationId) {
    if (falRes.ok) await settleSpend(service, reservationId, { requestId: requestIdFrom(text) });
    else await releaseSpend(service, reservationId);
  }

  // B. Guaranteed failure audit. Browser-side generation never calls /api/versions on
  //    failure, so a failed fal call would otherwise leave no row AND no event. The proxy
  //    is the only server chokepoint that sees every fal call, so log non-2xx here with
  //    cost_usd=0 + a failure_reason. (Pending/IN_PROGRESS polls return 200 and are skipped.)
  if (!falRes.ok) {
    await logEvent(service, {
      userId: user.id,
      type: "generate_failed",
      payload: {
        provider: "fal",
        cost_usd: 0,
        status: falRes.status,
        failure_reason: text.slice(0, 500),
        target,
      },
    });
  }

  return new NextResponse(text, {
    status: falRes.status,
    headers: { "Content-Type": falRes.headers.get("Content-Type") ?? "application/json" },
  });
}

export const GET = handler;
export const POST = handler;
export const PUT = handler;
