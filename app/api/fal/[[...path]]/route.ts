import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/ratelimit";
import { sumTodayCostUsd } from "@/lib/spend";

const TARGET_HEADER = "x-fal-target-url";

// NOTE: the fal queue truncates endpoint ids to <owner>/<alias> for status/result
// polling. Seedream's submit URL is `fal-ai/bytedance/seedream/v4.5/edit`, but its
// status/result URLs are `fal-ai/bytedance/requests/<id>...` (the `seedream/...` path
// is dropped). So we must allow the `fal-ai/bytedance` owner/alias, or every status
// poll 403s and the browser never receives the finished image.
const ALLOWED_MODEL_PREFIXES = [
  "fal-ai/nano-banana-pro", // covers /edit submit + queue status/result
  "fal-ai/bytedance",       // Seedream submit + queue status/result (owner/alias)
];

// The fal SDK (v1.6+) sometimes routes token-refresh and storage-initiate calls
// through the proxy. These hit rest.fal.ai rather than queue.fal.run and have
// paths like /tokens/ or /storage/upload/... that don't contain a model prefix.
// Pass them straight through — they carry no model-specific risk, and blocking
// them causes a 403 that the SDK does NOT retry (only 429/502/503/504 are retried).
const ALLOWED_REST_PATHS = ["/tokens/", "/storage/upload/"];

const DRAFT_MAX_PIXELS = 1024 * 1024;

function targetAllowed(raw: string | null): raw is string {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    if (!/(\.|^)fal\.(run|ai)$/.test(u.hostname)) return false;
    if (ALLOWED_REST_PATHS.some((p) => u.pathname.startsWith(p))) return true;
    return ALLOWED_MODEL_PREFIXES.some((p) => u.pathname.includes(p));
  } catch {
    return false;
  }
}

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
  if (req.method !== "GET" && !checkRateLimit(user.id))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  // 3. allowlist the fal target
  const target = req.headers.get(TARGET_HEADER);
  if (!targetAllowed(target)) {
    console.error("[fal-proxy] forbidden_target:", target ?? "(header missing)");
    return NextResponse.json({ error: "forbidden_target" }, { status: 403 });
  }

  // 4. daily spend cap — checked on every generation (POST) call
  if (req.method === "POST") {
    const spent = await sumTodayCostUsd(supabase);
    const cap = Number(process.env.DAILY_SPEND_CAP_USD ?? 2);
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
