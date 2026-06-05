import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/ratelimit";
import { sumTodayCostUsd } from "@/lib/spend";

const TARGET_HEADER = "x-fal-target-url";

const ALLOWED_MODEL_PREFIXES = [
  "fal-ai/nano-banana-pro",
  "fal-ai/bytedance/seedream",
];

const DRAFT_MAX_PIXELS = 1024 * 1024;

function targetAllowed(raw: string | null): raw is string {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    if (!/(\.|^)fal\.(run|ai)$/.test(u.hostname)) return false;
    return ALLOWED_MODEL_PREFIXES.some((p) => u.pathname.includes(p));
  } catch {
    return false;
  }
}

// VERIFY: these models use resolution tiers, not image_size, so this cap is currently
// inert. Cost control = rate limit + num_images:1 until CC-9.
function resolutionOk(body: unknown): boolean {
  if ((process.env.MAX_RESOLUTION ?? "draft") === "final") return true;
  const size = (body as { image_size?: unknown })?.image_size;
  if (typeof size === "string") {
    const m = size.match(/(\d+)x(\d+)/);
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
  if (!targetAllowed(target))
    return NextResponse.json({ error: "forbidden_target" }, { status: 403 });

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

  // 6. inject key + forward
  const falRes = await fetch(target, {
    method: req.method,
    headers: { Authorization: `Key ${process.env.FAL_KEY}`, "Content-Type": "application/json" },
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
