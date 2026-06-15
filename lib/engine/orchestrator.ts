import { ALL_ADAPTERS, type ModelAdapter } from "./adapters";
import { gradeOutput } from "./qc";
import type {
  GenerationInput,
  GradedResult,
  ModelResult,
  OrchestrateCallbacks,
  OrchestrationOutput,
  QcVerdict,
} from "./types";

const MAX_RETRIES = Number(process.env.MAX_RETRIES ?? 1);
const QC_COST_USD = 0.002;

// Injectable deps make the orchestrator unit-testable with zero network/mocks.
export interface OrchestrateDeps {
  adapters?: ModelAdapter[];
  grade?: (outputUrl: string, instruction: string, sourceImageUrl?: string, inputType?: GenerationInput["inputType"]) => Promise<QcVerdict>;
}

export const INPUT_PREAMBLES: Record<GenerationInput["inputType"], string> = {
  photoreal_edit:
    "Photoreal architectural edit. Preserve the existing building geometry, camera angle, layout, openings, and identity. Change only what the instruction requests.",
  lineart_render:
    "Architectural lineart-to-render. Interpret the drawing as a finished photoreal architectural render with plausible materials, lighting, depth, and context. The sketch is a guide, not a content lock.",
  text_to_image:
    "Architectural text-to-image concept generation. Create a coherent, realistic architectural image from the brief with strong composition and plausible materials.",
};

/**
 * The exact prompt string sent to the model: a fixed architectural preamble followed by
 * the user's instruction. Shared so the UI can preview precisely what fal receives.
 */
export function composeInstruction(
  inputType: GenerationInput["inputType"],
  instruction: string,
): string {
  return `${INPUT_PREAMBLES[inputType]}\n\nUser instruction: ${instruction}`;
}

function selectAdapters(input: GenerationInput, all: ModelAdapter[]): ModelAdapter[] {
  const hasSource = !!input.sourceImageUrl;
  // Explicit model list overrides mode — use exactly those IDs (intersected with known adapters).
  if (input.models && input.models.length > 0) {
    const pinned = all.filter((a) => input.models!.includes(a.id) && a.supports(input.inputType, hasSource));
    return pinned.length > 0 ? pinned : all.filter((a) => a.supports(input.inputType, hasSource)).slice(0, 1);
  }
  const eligible = all.filter((a) => a.supports(input.inputType, hasSource));
  const preferred = [...eligible].sort((a, b) => {
    const rank = (id: string) => {
      if (input.inputType === "text_to_image" && !hasSource) return id.includes("ideogram") ? 0 : 1;
      if (input.inputType === "lineart_render") return id.includes("seedream") ? 0 : 1;
      return id.includes("nano-banana-pro") ? 0 : id.includes("seedream") ? 1 : 2;
    };
    return rank(a.id) - rank(b.id);
  });
  if (input.mode === "cost")
    return [...preferred]
      .sort((a, b) => a.estimateCostUsd(input.resolution) - b.estimateCostUsd(input.resolution))
      .slice(0, 1);
  if (input.mode === "latency") return preferred.slice(0, 2);
  return preferred; // quality
}

function prepareInput(input: GenerationInput): GenerationInput {
  return {
    ...input,
    instruction: composeInstruction(input.inputType, input.instruction),
  };
}

function refine(input: GenerationInput, reasons: string[]): GenerationInput {
  if (!reasons.length) return input;
  return {
    ...input,
    instruction: `${input.instruction}\nFix these issues from the previous attempt: ${reasons.join("; ")}.`,
  };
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

  while (retries <= MAX_RETRIES) {
    const adapters = selectAdapters(input, allAdapters);
    const attempt = prepareInput(retries === 0 ? input : refine(input, lastReasons));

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
