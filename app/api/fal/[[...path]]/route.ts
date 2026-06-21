import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isFalProxyTargetAllowed } from "@/lib/fal/proxyAllowlist";
import { consumeRateLimit } from "@/lib/ratelimit";
import { sumTodayCostUsd } from "@/lib/spend";
import { resolveDailyCap } from "@/lib/usage/limits";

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
  // 1. require auth
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // 2. rate limit — only gate new submissions (POST/PUT), not status polls (GET)
  if (req.method !== "GET" && !(await consumeRateLimit(`${user.id}:fal`, Number(process.env.RATE_LIMIT_PER_MIN ?? 10))))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  // 3. allowlist the fal target
  const target = req.headers.get(TARGET_HEADER);
  if (!isFalProxyTargetAllowed(target)) {
    console.error("[fal-proxy] forbidden_target:", target ?? "(header missing)");
    return NextResponse.json({ error: "forbidden_target" }, { status: 403 });
  }

  // 4. daily spend cap — checked on every generation (POST) call. Uses the user's own cap
  //    (Account → Usage) when set, else the system default.
  if (req.method === "POST") {
    const spent = await sumTodayCostUsd(supabase);
    const { data: profile } = await supabase
      .from("profiles")
      .select("daily_spend_cap_usd")
      .eq("id", user.id)
      .maybeSingle();
    const cap = resolveDailyCap(
      (profile as { daily_spend_cap_usd?: number | null } | null)?.daily_spend_cap_usd ?? null,
      Number(process.env.DAILY_SPEND_CAP_USD ?? 2),
    );
    if (spent >= cap) {
      return NextResponse.json(
        { error: "daily_spend_cap_exceeded", spent, cap },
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
  return new NextResponse(text, {
    status: falRes.status,
    headers: { "Content-Type": falRes.headers.get("Content-Type") ?? "application/json" },
  });
}

export const GET = handler;
export const POST = handler;
export const PUT = handler;
