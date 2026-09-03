// Pure flywheel logic — no DB/network, fully unit-testable. The cron worker supplies the rows.

/** Minimum endorsed examples before a style LoRA is worth training. */
export const MIN_TRAINING_IMAGES = 10;
/** Default training steps for fal flux LoRA training. */
export const DEFAULT_TRAINING_STEPS = 1000;

/**
 * A render is training-worthy only once a person has endorsed it — by approving it, or by
 * paying to render it at 4K (see lib/flywheel/endorse.ts), which marks it approved.
 *
 * This used to also accept any render QC scored above 0.85. That clause could never fire (its
 * only caller was the approve route, where the status is already "approved"), and making it fire
 * would have been worse than leaving it dead: a high QC score is Gemini's opinion, and the eval
 * harness establishes that we cannot yet validate that judge. Training a practice's house-style
 * model on renders nobody endorsed, chosen by an unvalidated judge, makes the moat cheaper to
 * fill and worth less once filled.
 */
export function shouldCaptureForTraining(opts: { status?: string | null }): boolean {
  return opts.status === "approved";
}

export interface CohortAsset {
  id: string;
  user_id: string;
  org_id: string | null;
}

export interface ExistingLora {
  org_id: string | null;
  user_id: string | null;
  status: string;
}

export interface Cohort {
  scope: "org" | "user";
  id: string;          // org_id or user_id
  assetIds: string[];
}

/**
 * Group training assets into trainable cohorts. A firm (org_id) is the preferred scope; assets
 * without an org fall back to a per-user cohort. A cohort is returned only when it has at least
 * `minImages` examples AND has no existing LoRA already pending/training/ready for that scope
 * (so we never kick off a duplicate or redundant job).
 */
export function selectTrainableCohorts(
  assets: CohortAsset[],
  existingLoras: ExistingLora[],
  minImages = MIN_TRAINING_IMAGES,
): Cohort[] {
  const active = new Set(["pending", "training", "ready"]);
  const orgTaken = new Set(existingLoras.filter((l) => l.org_id && active.has(l.status)).map((l) => l.org_id));
  const userTaken = new Set(
    existingLoras.filter((l) => !l.org_id && l.user_id && active.has(l.status)).map((l) => l.user_id),
  );

  const groups = new Map<string, Cohort>();
  for (const a of assets) {
    const scope: "org" | "user" = a.org_id ? "org" : "user";
    const id = a.org_id ?? a.user_id;
    const key = `${scope}:${id}`;
    let c = groups.get(key);
    if (!c) {
      c = { scope, id, assetIds: [] };
      groups.set(key, c);
    }
    c.assetIds.push(a.id);
  }

  return [...groups.values()].filter((c) => {
    if (c.assetIds.length < minImages) return false;
    return c.scope === "org" ? !orgTaken.has(c.id) : !userTaken.has(c.id);
  });
}
