import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { publicUrl, RENDER_CACHE_SECONDS } from "@/lib/storage";
import { r2Put } from "@/lib/storage/r2";
import { avatarUploadSchema } from "@/lib/validation";
import { consumeRateLimit } from "@/lib/ratelimit";

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

// Upload a new profile avatar (small base64 image). Stored in the renders bucket under the
// user's folder; the path is saved to profiles.avatar_url and a signed URL is returned.
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  if (!(await consumeRateLimit(`${user.id}:avatar`, 12)))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const parsed = avatarUploadSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  const buf = Buffer.from(parsed.data.imageB64, "base64");
  if (buf.length === 0 || buf.length > 2_200_000)
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  const path = `${user.id}/avatar/${crypto.randomUUID()}.${EXT[parsed.data.mime]}`;
  try {
    await r2Put(path, buf, parsed.data.mime, RENDER_CACHE_SECONDS);
  } catch {
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }

  const { error: dbErr } = await supabase
    .from("profiles")
    .upsert({ id: user.id, avatar_url: path }, { onConflict: "id" });
  if (dbErr) return NextResponse.json({ error: "server_error" }, { status: 500 });

  return NextResponse.json({ avatarUrl: publicUrl(path) });
}

// Remove the avatar (revert to the initials fallback).
export async function DELETE() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { error } = await supabase
    .from("profiles")
    .upsert({ id: user.id, avatar_url: null }, { onConflict: "id" });
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
