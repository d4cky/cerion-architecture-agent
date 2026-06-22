import type { SupabaseClient } from "@supabase/supabase-js";
import { shouldCaptureForTraining } from "./cohorts";

/**
 * Capture a winning render as a training example. Idempotent (unique on version_id), best-effort
 * (never throws — a flywheel write must not fail an approval). Pulls the input geometry from the
 * project and the finalized prompt + render from the version so each row is a self-contained
 * (input → prompt → output) training triple.
 */
export async function captureTrainingAsset(
  sb: SupabaseClient,
  { versionId, userId }: { versionId: string; userId: string },
): Promise<boolean> {
  try {
    const { data: v } = await sb
      .from("render_versions")
      .select("id, project_id, feedback_text, image_url, qc_score, status")
      .eq("id", versionId)
      .maybeSingle();
    if (!v) return false;
    if (!shouldCaptureForTraining({ status: v.status, qcScore: v.qc_score })) return false;

    const { data: p } = await sb
      .from("projects")
      .select("id, org_id, source_image_url")
      .eq("id", v.project_id)
      .maybeSingle();

    const { error } = await sb.from("training_assets").upsert(
      {
        user_id: userId,
        org_id: p?.org_id ?? null,
        project_id: v.project_id,
        version_id: v.id,
        input_geometry_url: p?.source_image_url ?? null,
        finalized_prompt: v.feedback_text ?? null,
        winning_render_url: v.image_url ?? null,
        qc_score: v.qc_score ?? null,
      },
      { onConflict: "version_id", ignoreDuplicates: true },
    );
    return !error;
  } catch {
    return false;
  }
}
