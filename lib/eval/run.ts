/**
 * Runs a golden set against one model and returns a result per case.
 *
 * Dependencies are injected the same way `orchestrate()` takes them, so the whole pipeline is
 * testable — and runnable as a dry run — without touching fal or Gemini.
 */
import type { CaseResult, GoldenCase } from "./types";

export interface EvalDeps {
  generate: (c: GoldenCase) => Promise<{ imageUrl: string; latencyMs: number; costUsd: number }>;
  grade: (c: GoldenCase, imageUrl: string) => Promise<{ score: number; pass: boolean }>;
  /** Charged for a case whose generation threw, where the real cost is unknowable. */
  modelCostUsd: number;
}

/**
 * Cases run one at a time, not in parallel: an eval spends real money, and serial execution
 * keeps it inside provider rate limits and interruptible at a known cost.
 *
 * Never throws. A failing case becomes a failed result and the run continues — aborting a paid
 * run halfway would waste everything already spent and leave an unusable partial scorecard.
 */
export async function runEval(
  cases: GoldenCase[],
  deps: EvalDeps,
  onCase?: (result: CaseResult) => void,
): Promise<CaseResult[]> {
  const results: CaseResult[] = [];

  for (const c of cases) {
    const base = { caseId: c.id, workflow: c.workflow };
    let result: CaseResult;
    try {
      const gen = await deps.generate(c);
      try {
        const verdict = await deps.grade(c, gen.imageUrl);
        result = { ...base, ok: true, score: verdict.score, pass: verdict.pass, costUsd: gen.costUsd, latencyMs: gen.latencyMs };
      } catch (e) {
        // The image exists and was billed, but an unscored case can't be compared against a
        // baseline — so it counts as a failure rather than a silent gap in the mean.
        result = {
          ...base, ok: false, score: 0, pass: false,
          costUsd: gen.costUsd, latencyMs: gen.latencyMs,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    } catch (e) {
      // Generation threw: we can't know whether fal billed it, so assume it did.
      result = {
        ...base, ok: false, score: 0, pass: false,
        costUsd: deps.modelCostUsd, latencyMs: 0,
        error: e instanceof Error ? e.message : String(e),
      };
    }
    results.push(result);
    onCase?.(result);
  }

  return results;
}
