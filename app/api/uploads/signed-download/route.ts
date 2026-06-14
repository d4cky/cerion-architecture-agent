import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { RENDERS_BUCKET, signDownload } from "@/lib/storage";
import { uploadSignedDownloadSchema } from "@/lib/validation";

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = uploadSignedDownloadSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.format() }, { status: 400 });
  const { path } = parsed.data;
  if (!path.startsWith(`${user.id}/originals/`)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const service = createServiceClient();
  const { data } = await service.storage.from(RENDERS_BUCKET).list(`${user.id}/originals`, {
    search: path.split("/").pop(),
    limit: 1,
  });
  if (!data || data.length === 0) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const signedUrl = await signDownload(service, path, 60 * 60);
  return NextResponse.json({ signedUrl });
}
