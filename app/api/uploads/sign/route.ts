import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { RENDERS_BUCKET } from "@/lib/storage";
import { consumeRateLimit } from "@/lib/ratelimit";
import {
  ALLOWED_UPLOAD_MIME_PREFIXES,
  ALLOWED_UPLOAD_MIME_TYPES,
  sanitizeFilename,
  uploadSignSchema,
} from "@/lib/validation";

// Returns a one-time signed upload URL so the client PUTs the original render
// straight to storage (keeps big files off the function).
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
  const path = `${user.id}/originals/${crypto.randomUUID()}-${safe}`;

  const service = createServiceClient();
  const { data, error } = await service.storage.from(RENDERS_BUCKET).createSignedUploadUrl(path, {
    upsert: false,
  });
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });

  // client uploads with: supabase.storage.from(bucket).uploadToSignedUrl(path, token, file)
  return NextResponse.json({ path: data.path, token: data.token, maxBytes: size });
}
