import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { enhanceVersionSchema } from "@/lib/validation";
import { submitUpscale } from "@/lib/engine/adapters";
import { signDownload } from "@/lib/storage";

// Submit-only: kicks off the 4K upscale on fal's queue and returns a request id
// immediately. The client then polls the sibling `result` route until it lands, so no
// function is held open for the multi-minute render. Node runtime is required for the
// Buffer-based image-size read in submitUpscale.
export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ versionId: string }> },
) {
  const { versionId: sourceVersionId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = enhanceVersionSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.format() }, { status: 400 });
  const { projectId } = parsed.data;

  const { data: project } = await supabase
    .from("projects")
    .select("id, deleted_at")
    .eq("id", projectId)
    .single();
  if (!project || project.deleted_at) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const { data: source } = await supabase
    .from("render_versions")
    .select("id, parent_id, feedback_text, image_url, source, resolution")
    .eq("id", sourceVersionId)
    .eq("project_id", projectId)
    .single();
  if (!source) return NextResponse.json({ error: "version_not_found" }, { status: 404 });
  if (source.parent_id === null && source.feedback_text === null) {
    return NextResponse.json({ error: "base_version_cannot_be_enhanced" }, { status: 400 });
  }
  if (source.source === "final" || source.resolution === "final") {
    return NextResponse.json({ error: "already_enhanced" }, { status: 400 });
  }
  if (!source.image_url) return NextResponse.json({ error: "missing_image" }, { status: 400 });

  const service = createServiceClient();
  const sourceUrl = await signDownload(service, source.image_url, 60 * 30);
  try {
    const { modelId, requestId } = await submitUpscale(sourceUrl);
    return NextResponse.json({ requestId, modelId }, { status: 202 });
  } catch (e) {
    return NextResponse.json(
      { error: "enhance_submit_failed", detail: e instanceof Error ? e.message : String(e) },
      { status: 502 },
    );
  }
}
