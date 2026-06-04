import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { RENDERS_BUCKET } from "@/lib/storage";

// Returns a one-time signed upload URL so the client PUTs the original render
// straight to storage (keeps big files off the function).
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { filename } = (await req.json().catch(() => ({}))) as { filename?: string };
  const safe = (filename ?? "upload.png").replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `${user.id}/originals/${crypto.randomUUID()}-${safe}`;

  const service = createServiceClient();
  const { data, error } = await service.storage.from(RENDERS_BUCKET).createSignedUploadUrl(path);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // client uploads with: supabase.storage.from(bucket).uploadToSignedUrl(path, token, file)
  return NextResponse.json({ path: data.path, token: data.token });
}
