import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isFalProxyTargetAllowed, isFalModelTarget } from "@/lib/fal/proxyAllowlist";
import { consumeRateLimit } from "@/lib/ratelimit";
import { recordLedgerSpend, sumLedgerTodayUsd } from "@/lib/spend";
import { estimateCostForFalTarget } from "@/lib/engine/adapters";
import { evaluateSpend, readUserCapInputs } from "@/lib/usage/enforce";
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

  // 4. daily spend cap — checked on every generation (POST). Two ceilings: the user's
  //    tier cap (lowered by any self-set cap) and the global all-users backstop. Rejections
  //    are logged to events with the user_id so the operator can see who hit the wall.
  if (req.method === "POST") {
    const [userSpent, globalSpent, capInputs] = await Promise.all([
      sumLedgerTodayUsd(service, user.id),
      sumLedgerTodayUsd(service),
      readUserCapInputs(supabase, user.id),
    ]);
    // Invite-only: unapproved users can't spend even if they call the API directly.
    if (!canUseApp({ email: user.email, tier: capInputs.tier, approved: capInputs.approved })) {
      return NextResponse.json({ error: "not_approved" }, { status: 403 });
    }
    const decision = evaluateSpend({
      tier: capInputs.tier,
      profileCap: capInputs.profileCap,
      userSpent,
      globalSpent,
    });
    if (!decision.ok) {
      await logEvent(service, {
        userId: user.id,
        type: "spend_rejected",
        payload: { reason: decision.reason, spent: decision.spent, cap: decision.cap },
      });
      return NextResponse.json(
        { error: decision.reason, spent: decision.spent, cap: decision.cap },
        { status: 402 },
      );
    }
  }

  // 5. resolution cap (free tier)
  let body: string | undefined;
  if (req.method !== "GET") {
    const json = await req.json().catch(() => ({}));
    if (!resolutionOk(json))
      return NextResponse.json({ error: "resolution_exceeded" }, { status: 403 });
    body = JSON.stringify(json);
  }

  // 6. inject key + forward; pass through fal-specific control headers from the SDK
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
  const falRes = await fetch(target, {
    method: req.method,
    headers: { Authorization: `Key ${process.env.FAL_KEY}`, "Content-Type": "application/json", ...extraHeaders },
    body,
  });

  const text = await falRes.text();

  // A. Authoritative spend recording. The proxy is the ONLY server chokepoint that sees every
  //    fal call, so it — not the client's voluntary /api/versions call — is where spend is booked.
  //    Record on a successful MODEL submit (POST to a model path, not a token/storage REST call,
  //    not a GET status poll). This is what the daily cap reads, so a client that skips
  //    /api/versions or tampers with render_versions can no longer generate for free.
  if (falRes.ok && req.method === "POST" && isFalModelTarget(target)) {
    await recordLedgerSpend(service, {
      userId: user.id,
      kind: "fal",
      costUsd: estimateCostForFalTarget(target!),
      target,
    }).catch((e) => console.error("[fal-proxy] ledger write failed:", e instanceof Error ? e.message : e));
  }

  // C. Guaranteed failure audit. Browser-side generation never calls /api/versions on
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
