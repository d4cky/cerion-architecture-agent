import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/ratelimit";

// The @fal-ai/client proxy contract: the browser sends each fal call here with the
// real fal endpoint in a header. We auth, guard, inject the key, and forward.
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
    // queue.fal.run and fal.run are both used by fal.subscribe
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
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // 2. rate limit
  if (!checkRateLimit(user.id))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  // 3. allowlist the fal target
  const target = req.headers.get(TARGET_HEADER);
  if (!targetAllowed(target))
    return NextResponse.json({ error: "forbidden_target" }, { status: 403 });

  // 4. resolution cap (free tier)
  let body: string | undefined;
  if (req.method !== "GET") {
    const json = await req.json().catch(() => ({}));
    if (!resolutionOk(json))
      return NextResponse.json({ error: "resolution_exceeded" }, { status: 403 });
    body = JSON.stringify(json);
  }

  // 5. inject key + forward (each fal call is short -> never hits the Hobby timeout)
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
