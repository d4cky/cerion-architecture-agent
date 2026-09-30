import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { enhanceResultSchema } from "@/lib/validation";
import { ENHANCE_STEP } from "@/lib/engine/models/registry";
import { openJob } from "@/lib/engine/gateway/token";
import { checkJob } from "@/lib/engine/gateway/jobs";
import { renderPath, publicUrl } from "@/lib/storage";
import { persistRenderWithThumb } from "@/lib/thumbnail";
import { logEvent } from "@/lib/events";
import { generateAndPersistVersionTitle } from "@/lib/title/generate";
import { endorseVersion } from "@/lib/flywheel/endorse";
import { costUsdFor } from "@/lib/engine/models/costs";

// Poll + finalize: checks the queued upscale and, once COMPLETED, persists the 4K image
// and inserts the final version. Returns { status: "pending" } while it's still running,
// so each call is short. Node runtime + a modest budget for the one-time image copy.
export const runtime = "nodejs";
export const maxDuration = 60;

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

  const parsed = enhanceResultSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const { projectId, job } = parsed.data;
  const claims = openJob(job, user.id);
  if (!claims || claims.k !== ENHANCE_STEP.id) return NextResponse.json({ error: "unknown_job" }, { status: 404 });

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

  // Idempotency: if a final child of this source already exists (e.g. an earlier poll
  // already finalized, or a double-submit), return it instead of inserting again.
  const { data: existing } = await supabase
    .from("render_versions")
    .select("*")
    .eq("project_id", projectId)
    .eq("parent_id", sourceVersionId)
    .eq("source", "final")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing) {
    const signedUrl = existing.image_url ? publicUrl(existing.image_url as string) : undefined;
    return NextResponse.json({ state: "done", ...existing, signedUrl, passedThreshold: true });
  }

  let poll;
  try {
    poll = await checkJob(claims);
  } catch (e) {
    console.error("[enhance/result] poll failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ state: "error", error: "engine_unavailable" }, { status: 502 });
  }
  if (poll.state === "queued" || poll.state === "running") return NextResponse.json({ state: "pending" });
  if (poll.state === "failed") {
    console.error("[enhance/result] failed:", poll.detail);
    return NextResponse.json({ state: "error", error: poll.code }, { status: 502 });
  }

  const finalVersionId = crypto.randomUUID();
  const path = renderPath(user.id, projectId, finalVersionId);
  try {
    await persistRenderWithThumb(path, poll.outputUrl);
  } catch (e) {
    console.error("[enhance/result] persist failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ state: "error", error: "persist_failed" }, { status: 502 });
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
      model_used: ENHANCE_STEP.id,
      qc_score: source.qc_score,
      status: "ready",
      resolution: "final",
      cost_usd: costUsdFor(ENHANCE_STEP.id),
      aspect_ratio: source.aspect_ratio,
      seedream_size: source.seedream_size,
      batch_id: null,
      generator_label: null,
      source: "final",
      is_winner: true,
      title,
      created_by: user.id,
      author_email: user.email ?? null,
    })
    .select()
    .single();
  if (error) return NextResponse.json({ state: "error", error: "server_error" }, { status: 500 });

  await logEvent(supabase, {
    userId: user.id,
    projectId,
    versionId: finalVersionId,
    type: "generate_done",
    payload: { model: ENHANCE_STEP.id, cost: costUsdFor(ENHANCE_STEP.id), sourceVersionId, action: "enhance" },
  });

  // Data flywheel: paying to render at 4K endorses the SOURCE draft — the user spent money to
  // keep that specific image, which is at least as strong a signal as clicking Approve, and in
  // practice the only one anybody was giving. Endorse the source, never this 4K row: the 4K
  // image comes from the upscaler, so training a style LoRA on it would teach the upscaler's
  // characteristics rather than the practice's. Best-effort; never blocks the render.
  await endorseVersion(supabase, { versionId: sourceVersionId, userId: user.id });

  const signedUrl = publicUrl(path);
  if (!title && source.feedback_text) {
    void generateAndPersistVersionTitle(supabase, finalVersionId, source.feedback_text).catch((err) => {
      console.error("[enhance/result] title generation failed:", err instanceof Error ? err.message : err);
    });
  }

  return NextResponse.json({ state: "done", ...version, signedUrl, passedThreshold: true });
}
