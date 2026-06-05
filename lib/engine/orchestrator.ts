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
  grade?: (imageUrl: string, instruction: string) => Promise<QcVerdict>;
}

function selectAdapters(input: GenerationInput, all: ModelAdapter[]): ModelAdapter[] {
  // Explicit model list overrides mode — use exactly those IDs (intersected with known adapters).
  if (input.models && input.models.length > 0) {
    const pinned = all.filter((a) => input.models!.includes(a.id));
    return pinned.length > 0 ? pinned : all.slice(0, 1); // safety fallback
  }
  const eligible = all.filter((a) => a.supports(input.inputType));
  if (input.mode === "cost")
    return [...eligible]
      .sort((a, b) => a.estimateCostUsd(input.resolution) - b.estimateCostUsd(input.resolution))
      .slice(0, 1);
  if (input.mode === "latency") return eligible.slice(0, 2);
  return eligible; // quality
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
    const attempt = retries === 0 ? input : refine(input, lastReasons);

    // Each model generates + grades independently; callbacks fire as each lands,
    // so the first image paints at ~the fastest model's latency, not the sum.
    const failures: string[] = [];
    const graded = await Promise.all(
      adapters.map(async (a): Promise<GradedResult | null> => {
        try {
          const r: ModelResult = await a.generate(attempt);
          totalCost += r.costUsd;
          cb.onCandidate?.(r);
          const qc = await grade(r.imageUrl, input.instruction);
          totalCost += QC_COST_USD;
          const g: GradedResult = { ...r, qc };
          cb.onGraded?.(g);
          return g;
        } catch (e) {
          failures.push(e instanceof Error ? e.message : `${a.id}: failed`);
          return null;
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
