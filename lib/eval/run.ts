/**
 * Runs a golden set against one model and returns a result per case.
 *
 * Dependencies are injected the same way `orchestrate()` takes them, so the whole pipeline is
 * testable — and runnable as a dry run — without touching fal or Gemini.
 */
import { QC_PASS_THRESHOLD } from "@/lib/engine/qc";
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
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** Population standard deviation — describing the runs we have, not inferring a wider one. */
const sd = (xs: number[]) => Math.sqrt(mean(xs.map((x) => (x - mean(xs)) ** 2)));

export async function runEval(
  cases: GoldenCase[],
  deps: EvalDeps,
  onCase?: (result: CaseResult) => void,
  repeats = 1,
): Promise<CaseResult[]> {
  const results: CaseResult[] = [];

  for (const c of cases) {
    const scores: number[] = [];
    const latencies: number[] = [];
    const errors: string[] = [];
    let costUsd = 0;

    // Repeats measure the model's own variance. Diffusion output is stochastic, so a single
    // render per case cannot tell a real gap from a lucky one.
    for (let i = 0; i < repeats; i++) {
      try {
        const gen = await deps.generate(c);
        costUsd += gen.costUsd;
        latencies.push(gen.latencyMs);
        try {
          scores.push((await deps.grade(c, gen.imageUrl)).score);
        } catch (e) {
          // Billed, but an unscored render can't be compared against a baseline.
          errors.push(e instanceof Error ? e.message : String(e));
        }
      } catch (e) {
        // Generation threw: we can't know whether fal billed it, so assume it did.
        costUsd += deps.modelCostUsd;
        errors.push(e instanceof Error ? e.message : String(e));
      }
    }

    const score = scores.length > 0 ? mean(scores) : 0;
    const result: CaseResult = {
      caseId: c.id,
      workflow: c.workflow,
      ok: scores.length > 0,
      score,
      pass: scores.length > 0 && score >= QC_PASS_THRESHOLD,
      costUsd,
      latencyMs: latencies.length > 0 ? mean(latencies) : 0,
      runs: repeats,
      okRuns: scores.length,
      scoreSd: scores.length >= 2 ? sd(scores) : undefined,
      error: errors[0],
    };
    results.push(result);
    onCase?.(result);
  }

  return results;
}
