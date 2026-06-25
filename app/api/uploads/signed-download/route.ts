import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { publicUrl } from "@/lib/storage";
import { uploadSignedDownloadSchema } from "@/lib/validation";

// Resolve a viewable URL for a previously-uploaded original. Objects now live in R2 behind a
// public CDN, so this just validates ownership (by path prefix) and returns the public URL.
// Retained for backward compatibility — the in-app upload flow gets the URL from /uploads/sign.
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = uploadSignedDownloadSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const { path } = parsed.data;
  if (!path.startsWith(`${user.id}/originals/`)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  return NextResponse.json({ signedUrl: publicUrl(path) });
}
