import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/ratelimit";

// The @fal-ai/client proxy contract: the browser sends each fal call here with the
// real fal endpoint in a header. We auth, guard, inject the key, and forward.
// VERIFY: exact header name + fal hosts against your @fal-ai/client version.
const TARGET_HEADER = "x-fal-target-url";

const ALLOWED_HOSTS = new Set(["fal.run", "queue.fal.run", "rest.alpha.fal.ai"]);
const ALLOWED_MODEL_PREFIXES = [
  "fal-ai/nano-banana-pro",
  "fal-ai/gpt-image-1.5",
  "fal-ai/seedream",
  "fal-ai/any-vision-llm", // QC grader — VERIFY slug
];
const DRAFT_MAX_PIXELS = 1024 * 1024;

function targetAllowed(raw: string | null): raw is string {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    if (!ALLOWED_HOSTS.has(u.hostname)) return false;
    return ALLOWED_MODEL_PREFIXES.some((p) => u.pathname.includes(p));
  } catch {
    return false;
  }
}

function resolutionOk(body: unknown): boolean {
  if ((process.env.MAX_RESOLUTION ?? "draft") === "final") return true;
  const size = (body as { image_size?: unknown })?.image_size;
  if (typeof size === "string") {
    const m = size.match(/(\d+)x(\d+)/);
    if (m) return Number(m[1]) * Number(m[2]) <= DRAFT_MAX_PIXELS;
  }
  return true; // unknown shape -> allow; VERIFY per model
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
