/**
 * Turning eval runs into a decision.
 *
 * Deliberately conservative: the default is to keep the incumbent. A new model has to earn
 * its place by a stated margin, on enough cases to mean something, without costing more —
 * because "newer" is not evidence, and a model swap silently re-prices every render.
 */
import type { CaseResult, Scorecard, WorkflowSummary } from "./types";

const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);

function summarise(results: CaseResult[]): WorkflowSummary {
  const scored = results.filter((r) => r.ok);
  return {
    cases: results.length,
    // Successful runs only: averaging in a zero for a crashed request would understate the
    // model's quality and overstate its reliability's effect on quality. Reliability is
    // reported separately as failed/passRate.
    meanScore: mean(scored.map((r) => r.score)),
    passRate: results.length === 0 ? 0 : results.filter((r) => r.pass).length / results.length,
  };
}

export function buildScorecard(modelId: string, label: string, results: CaseResult[]): Scorecard {
  const byWorkflow: Record<string, WorkflowSummary> = {};
  for (const workflow of new Set(results.map((r) => r.workflow))) {
    byWorkflow[workflow] = summarise(results.filter((r) => r.workflow === workflow));
  }
  const overall = summarise(results);
  return {
    modelId,
    label,
    runAt: new Date().toISOString(),
    cases: results.length,
    ok: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    meanScore: overall.meanScore,
    passRate: overall.passRate,
    // Every attempt was billed, failures included.
    totalCostUsd: results.reduce((sum, r) => sum + r.costUsd, 0),
    meanLatencyMs: mean(results.map((r) => r.latencyMs)),
    byWorkflow,
  };
}

export interface WorkflowDelta {
  scoreDelta: number;
  passRateDelta: number;
  candidateCases: number;
  baselineCases: number;
}

export interface Comparison {
  candidate: Scorecard;
  baseline: Scorecard;
  scoreDelta: number;
  passRateDelta: number;
  /** Mean cost per case. Positive = the candidate is more expensive. */
  costDelta: number;
  byWorkflow: Record<string, WorkflowDelta>;
}

const perCase = (s: Scorecard) => (s.cases === 0 ? 0 : s.totalCostUsd / s.cases);

export function compareToBaseline(candidate: Scorecard, baseline: Scorecard): Comparison {
  const workflows = new Set([...Object.keys(candidate.byWorkflow), ...Object.keys(baseline.byWorkflow)]);
  const byWorkflow: Record<string, WorkflowDelta> = {};
  for (const w of workflows) {
    const c = candidate.byWorkflow[w];
    const b = baseline.byWorkflow[w];
    byWorkflow[w] = {
      scoreDelta: (c?.meanScore ?? 0) - (b?.meanScore ?? 0),
      passRateDelta: (c?.passRate ?? 0) - (b?.passRate ?? 0),
      candidateCases: c?.cases ?? 0,
      baselineCases: b?.cases ?? 0,
    };
  }
  return {
    candidate,
    baseline,
    scoreDelta: candidate.meanScore - baseline.meanScore,
    passRateDelta: candidate.passRate - baseline.passRate,
    costDelta: perCase(candidate) - perCase(baseline),
    byWorkflow,
  };
}

export interface PromotionRules {
  /** QC points a candidate must gain in a workflow before that workflow counts as a win. */
  minScoreGain: number;
  /** Cases a workflow needs before a win there can justify anything. */
  minCasesPerWorkflow: number;
  /**
   * QC points a workflow may lose before the swap needs a human. Defaults to `minScoreGain`,
   * so the rule is symmetric: a loss counts for as much as a win of the same size.
   */
  maxScoreRegression?: number;
}

export type Verdict = "promote" | "labs" | "reject";

/**
 * `promote` — wins somewhere by the margin, on enough cases, and costs no more.
 * `labs`    — wins, but costs more, so the trade is a judgement call for a human.
 * `reject`  — no qualifying win. The incumbent stays; this is the default outcome.
 */
export function promotionVerdict(c: Comparison, rules: PromotionRules): { verdict: Verdict; reasons: string[] } {
  const reasons: string[] = [];

  // A win only counts if both sides ran enough cases for the margin to mean anything.
  const hasEnoughCases = (d: WorkflowDelta) =>
    d.candidateCases >= rules.minCasesPerWorkflow && d.baselineCases >= rules.minCasesPerWorkflow;

  const wins = Object.entries(c.byWorkflow).filter(([, d]) => d.scoreDelta >= rules.minScoreGain);
  const credible = wins.filter(([, d]) => hasEnoughCases(d));
  const thin = wins.filter(([, d]) => !hasEnoughCases(d));

  for (const [w, d] of credible) reasons.push(`${w}: +${d.scoreDelta.toFixed(3)} QC over ${d.candidateCases} cases`);
  for (const [w, d] of thin)
    reasons.push(`${w}: +${d.scoreDelta.toFixed(3)} QC but only ${Math.min(d.candidateCases, d.baselineCases)} cases — too few to promote on (sample below ${rules.minCasesPerWorkflow})`);

  if (credible.length === 0) {
    if (thin.length === 0) reasons.push(`no workflow gained the required +${rules.minScoreGain} QC — incumbent stays`);
    return { verdict: thin.length > 0 ? "labs" : "reject", reasons };
  }

  // A model that wins three workflows and quietly loses a fourth is not a drop-in upgrade:
  // promoting it as the global default trades away a workflow nobody agreed to trade.
  const regressionLimit = rules.maxScoreRegression ?? rules.minScoreGain;
  const regressions = Object.entries(c.byWorkflow).filter(
    ([, d]) => hasEnoughCases(d) && d.scoreDelta <= -regressionLimit,
  );
  if (regressions.length > 0) {
    for (const [w, d] of regressions)
      reasons.push(`${w}: regresses ${d.scoreDelta.toFixed(3)} QC — a human decides whether that trade is acceptable`);
    return { verdict: "labs", reasons };
  }

  if (c.costDelta > 0) {
    reasons.push(`costs $${c.costDelta.toFixed(4)} more per case — quality gain is real but the trade needs a human`);
    return { verdict: "labs", reasons };
  }

  if (c.costDelta < 0) reasons.push(`and costs $${Math.abs(c.costDelta).toFixed(4)} less per case`);
  return { verdict: "promote", reasons };
}
