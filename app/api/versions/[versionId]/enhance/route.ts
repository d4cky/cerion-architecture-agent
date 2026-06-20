import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { enhanceVersionSchema } from "@/lib/validation";
import { upscaleImage } from "@/lib/engine/adapters";
import { persistFromUrl, renderPath, signDownload } from "@/lib/storage";
import { logEvent } from "@/lib/events";
import { generateAndPersistVersionTitle } from "@/lib/title/generate";

// The 4K upscale runs synchronously inside this handler via fal (unlike generation,
// which polls fal client-side through the proxy). A clarity upscale can take 1–4 min,
// so the function must be allowed to run long — without this, Vercel kills it at the
// platform default (10–15s); fal still finishes and returns, but to a dead function,
// so the client never receives the new version. Node runtime is required for the
// Buffer-based image-size read in the upscaler.
export const runtime = "nodejs";
export const maxDuration = 300;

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
    .select("*")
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
  const sourceUrl = await signDownload(service, source.image_url, 60 * 10);
  let upscaled;
  try {
    upscaled = await upscaleImage(sourceUrl);
  } catch (e) {
    return NextResponse.json(
      { error: "enhance_failed", detail: e instanceof Error ? e.message : String(e) },
      { status: 502 },
    );
  }

  const finalVersionId = crypto.randomUUID();
  const path = renderPath(user.id, projectId, finalVersionId);
  try {
    await persistFromUrl(service, path, upscaled.imageUrl);
  } catch (e) {
    return NextResponse.json({ error: `persist_failed: ${(e as Error).message}` }, { status: 502 });
  }

  const title = source.title ? `${source.title} - 4K` : null;
  const { data: version, error } = await supabase
    .from("render_versions")
    .insert({
      id: finalVersionId,
      project_id: projectId,
      parent_id: sourceVersionId,
      feedback_text: source.feedback_text,
      image_url: path,
      model_used: upscaled.modelId,
      qc_score: source.qc_score,
      status: "ready",
      resolution: "final",
      cost_usd: upscaled.costUsd,
      aspect_ratio: source.aspect_ratio,
      seedream_size: source.seedream_size,
      batch_id: null,
      generator_label: null,
      source: "final",
      is_winner: true,
      title,
    })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logEvent(supabase, {
    userId: user.id,
    projectId,
    versionId: finalVersionId,
    type: "generate_done",
    payload: { model: upscaled.modelId, cost: upscaled.costUsd, sourceVersionId, action: "enhance" },
  });

  const signedUrl = await signDownload(service, path);
  if (!title && source.feedback_text) {
    void generateAndPersistVersionTitle(supabase, finalVersionId, source.feedback_text).catch((err) => {
      console.error("[enhance] title generation failed:", err instanceof Error ? err.message : err);
    });
  }

  return NextResponse.json({ ...version, signedUrl, passedThreshold: true });
}
