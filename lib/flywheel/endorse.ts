import type { SupabaseClient } from "@supabase/supabase-js";
import { captureTrainingAsset } from "./capture";

/**
 * Mark a render endorsed by a person, and capture it for training.
 *
 * This is the *implicit* endorsement path: paying to render at 4K. It is at least as strong a
 * signal as clicking Approve — the user spent money to keep that specific image — and it costs
 * them no extra step, which matters because in practice nobody was clicking Approve at all
 * (0 approvals across every render in production as of 2026-09-03).
 *
 * The explicit path, POST /api/versions/[id]/approve, performs the same two steps inline because
 * it needs the updated row for its response.
 *
 * Always endorse the SOURCE draft, never the 4K output. The 4K image is produced by
 * clarity-upscaler, not by the generation model, so a style LoRA trained on it would learn the
 * upscaler's characteristics rather than the practice's.
 *
 * Best-effort by contract: never throws. A flywheel write must not fail the render it follows.
 */
export async function endorseVersion(
  sb: SupabaseClient,
  { versionId, userId }: { versionId: string; userId: string },
): Promise<boolean> {
  try {
    // Idempotent: re-approving an approved version is a no-op, and the capture upsert is keyed
    // on version_id, so a retried 4K poll cannot create a duplicate training asset.
    await sb.from("render_versions").update({ status: "approved" }).eq("id", versionId);
    return await captureTrainingAsset(sb, { versionId, userId });
  } catch {
    return false;
  }
}
