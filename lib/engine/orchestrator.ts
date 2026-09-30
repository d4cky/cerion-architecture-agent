import { ALL_ADAPTERS, type ModelAdapter } from "./adapters";
import { MASKED_FILL_MODEL, creditsFor, specById } from "./models/registry";
import { gradeOutput } from "./qc";
import { composeInstruction } from "./composeInstruction";
import type {
  GenerationInput,
  GradedResult,
  ModelResult,
  OrchestrateCallbacks,
  OrchestrationOutput,
  QcVerdict,
} from "./types";

// Default 0: QC is a RANKER, not a gate. We fan out across the strong models in one pass and
// land the ✓ on the best — we never silently regenerate ("make it again and again"). Set
// MAX_RETRIES>0 only if you explicitly want auto-retry behavior back.
const MAX_RETRIES = Number(process.env.MAX_RETRIES ?? 0);
export const QC_COST_USD = 0.002;

// composeInstruction lives in its own dependency-free module so client components can preview
// the exact text. Re-exported here to keep existing import sites (and tests) working.
export { composeInstruction };

// Injectable deps make the orchestrator unit-testable with zero network/mocks.
export interface OrchestrateDeps {
  adapters?: ModelAdapter[];
  grade?: (outputUrl: string, instruction: string, sourceImageUrl?: string, inputType?: GenerationInput["inputType"]) => Promise<QcVerdict>;
}

export function selectAdapters(input: GenerationInput, all: ModelAdapter[]): ModelAdapter[] {
  const hasSource = !!input.sourceImageUrl;
  // Surgical delta loop: a painted mask means "regenerate only this region". Route straight to
  // the masked-fill model regardless of mode — it's the only adapter that honours the mask, and
  // it's intentionally excluded from generic selection (supports() === false).
  if (input.maskImageUrl) {
    const fill = all.find((a) => a.id === MASKED_FILL_MODEL);
    if (fill) return [fill];
  }
  // Explicit model list overrides mode — use exactly those IDs (intersected with known adapters).
  if (input.models && input.models.length > 0) {
    const pinned = all.filter((a) => input.models!.includes(a.id) && a.supports(input.inputType, hasSource));
    return pinned.length > 0 ? pinned : all.filter((a) => a.supports(input.inputType, hasSource)).slice(0, 1);
  }
  const eligible = all.filter((a) => a.supports(input.inputType, hasSource));
  const preferred = [...eligible].sort((a, b) => {
    const rank = (id: string) => {
      if (input.inputType === "text_to_image" && !hasSource) return id === "ideogram-v2" ? 0 : 1;
      if (input.inputType === "lineart_render") return id === "seedream-4.5" ? 0 : 1;
      return id === "nano-banana-pro" ? 0 : id === "seedream-4.5" ? 1 : 2;
    };
    return rank(a.id) - rank(b.id);
  });
  // Structural models are OPT-IN only — reachable via an explicit `models` pick (handled above)
  // or as a workflow's default lead, never via mode-based auto-selection, since they underperform
  // as a blanket default (registry: fanOut false).
  const auto = preferred.filter((a) => specById(a.id)?.fanOut !== false);
  if (input.mode === "cost")
    return [...auto]
      .sort((a, b) => a.estimateCredits() - b.estimateCredits())
      .slice(0, 1);
  if (input.mode === "latency") return auto.slice(0, 2);
  return auto; // quality — fan out across the strong models, QC picks the winner
}

function refine(input: GenerationInput, reasons: string[]): GenerationInput {
  if (!reasons.length) return input;
  return {
    ...input,
    instruction: `${input.instruction}\nFix these issues from the previous attempt: ${reasons.join("; ")}.`,
  };
}

/** Attempts one orchestrate() call may make: the first, plus MAX_RETRIES. */
export const MAX_ATTEMPTS = Math.max(0, MAX_RETRIES) + 1;

/**
 * The most credits one orchestrate() call can take: every model it will select, on every allowed
 * attempt. Server routes that run the engine themselves (headless) reserve this up front and settle
 * to what was used afterwards, so the plan can't be crossed mid-render. (The dollar worst case,
 * for the backstop, is server-side: lib/engine/serverAdapters.ts worstCaseCostUsd.)
 */
export function worstCaseCredits(input: GenerationInput, adapters: ModelAdapter[] = ALL_ADAPTERS): number {
  const perAttempt = selectAdapters(input, adapters).reduce((sum, a) => sum + creditsFor(a.id), 0);
  return perAttempt * MAX_ATTEMPTS;
}

export async function orchestrate(
  input: GenerationInput,
  cb: OrchestrateCallbacks = {},
  deps: OrchestrateDeps = {},
): Promise<OrchestrationOutput> {
  const allAdapters = deps.adapters ?? ALL_ADAPTERS;
  const grade = deps.grade ?? gradeOutput;

  let retries = 0;
  let totalCost = 0;
  let lastReasons: string[] = [];
  let best: GradedResult[] = [];
  let lastFailures: string[] = [];

  // Compose the geometry directive once; QC still grades against the raw user instruction.
  const composed: GenerationInput = {
    ...input,
    instruction: composeInstruction(input.inputType, input.instruction, input.geometryLock ?? true),
  };

  while (retries <= MAX_RETRIES) {
    const adapters = selectAdapters(input, allAdapters);
    const attempt = retries === 0 ? composed : refine(composed, lastReasons);

    // Each model generates + grades independently; callbacks fire as each lands,
    // so the first image paints at ~the fastest model's latency, not the sum.
    const failures: string[] = [];
    let qcUnavailable = false;
    const graded = await Promise.all(
      adapters.map(async (a): Promise<GradedResult | null> => {
        // Generation is the fatal step: if the model itself errors, we have no image.
        let r: ModelResult;
        try {
          r = await a.generate(attempt, (status, queuePosition) => {
            cb.onModelProgress?.(a.id, status, queuePosition);
          });
          totalCost += r.costUsd;
          cb.onCandidate?.(r);
        } catch (e) {
          failures.push(e instanceof Error ? e.message : `${a.id}: failed`);
          return null;
        }

        // Grading is best-effort: a QC failure (key missing, image fetch, 5xx, etc.)
        // must NOT throw away a successfully generated image. Keep it as a soft draft.
        try {
          const qc = await grade(r.imageUrl, input.instruction, input.sourceImageUrl, input.inputType);
          totalCost += QC_COST_USD;
          const g: GradedResult = { ...r, qc };
          cb.onGraded?.(g);
          return g;
        } catch (e) {
          qcUnavailable = true;
          failures.push(e instanceof Error ? e.message : "qc_unavailable");
          return { ...r, qc: { score: 0, pass: false, reasons: ["qc_unavailable"] } };
        }
      }),
    );
    lastFailures = failures;

    best = graded
      .filter((g): g is GradedResult => g !== null)
      .sort((a, b) => b.qc.score - a.qc.score);

    const winner = best.find((g) => g.qc.pass);
    if (winner)
      return { winner, candidates: best, totalCostUsd: totalCost, retries, passedThreshold: true };

    // We have image(s) but QC couldn't score them. Retrying won't fix QC and only
    // burns money, so return the image now as a soft (unscored) draft.
    if (best.length > 0 && qcUnavailable)
      return {
        winner: best[0],
        candidates: best,
        totalCostUsd: totalCost,
        retries,
        passedThreshold: false,
        qcUnavailable: true,
      };

    lastReasons = best[0]?.qc.reasons ?? [];
    retries++;
  }

  return {
    winner: best[0] ?? null,
    candidates: best,
    totalCostUsd: totalCost,
    retries: retries - 1,
    passedThreshold: false,
    failures: best.length === 0 ? lastFailures : undefined,
  };
}
