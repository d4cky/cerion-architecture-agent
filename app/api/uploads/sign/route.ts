import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { publicUrl } from "@/lib/storage";
import { r2PresignPut } from "@/lib/storage/r2";
import { consumeRateLimit } from "@/lib/ratelimit";
import {
  ALLOWED_UPLOAD_MIME_PREFIXES,
  ALLOWED_UPLOAD_MIME_TYPES,
  sanitizeFilename,
  uploadSignSchema,
} from "@/lib/validation";

export const runtime = "nodejs";

// Returns a presigned PUT URL so the client uploads the original straight to R2 (keeps big
// files off the function). The client then PUTs the file to `url` with the SAME Content-Type,
// and reads it back from the public CDN at `publicUrl` — no separate signed-download round-trip.
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Anti-spam: cap signed-upload-URL requests per user across instances.
  if (!(await consumeRateLimit(`${user.id}:upload`, 30)))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const parsed = uploadSignSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const { filename, contentType, size } = parsed.data;
  const allowedType =
    ALLOWED_UPLOAD_MIME_TYPES.includes(contentType as (typeof ALLOWED_UPLOAD_MIME_TYPES)[number]) ||
    ALLOWED_UPLOAD_MIME_PREFIXES.some((prefix) => contentType.startsWith(prefix));
  if (!allowedType) {
    return NextResponse.json({ error: "unsupported_file_type" }, { status: 415 });
  }
  const safe = sanitizeFilename(filename);
  // Keyed under the user's folder so RLS-equivalent ownership is enforced by path prefix.
  const path = `${user.id}/originals/${crypto.randomUUID()}-${safe}`;

  let url: string;
  try {
    url = await r2PresignPut(path, contentType);
  } catch {
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }

  // client uploads with: fetch(url, { method: "PUT", headers: { "Content-Type": contentType }, body: file })
  return NextResponse.json({ url, path, publicUrl: publicUrl(path), maxBytes: size });
}
