/**
 * Turning eval runs into a decision.
 *
 * Deliberately conservative: the default is to keep the incumbent. A new model has to earn
 * its place by a stated margin, on enough cases to mean something, without costing more —
 * because "newer" is not evidence, and a model swap silently re-prices every render.
 */
import type { JudgeAgreement, JudgeStatus } from "./human";
import type { CaseResult, Scorecard, WorkflowSummary } from "./types";

const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);

function summarise(results: CaseResult[]): WorkflowSummary {
  const scored = results.filter((r) => r.ok);
  const scores = scored.map((r) => r.score);
  const meanScore = mean(scores);
  const scoreSd = scores.length === 0 ? 0 : Math.sqrt(mean(scores.map((x) => (x - meanScore) ** 2)));
  return {
    cases: results.length,
    // Successful runs only: averaging in a zero for a crashed request would understate the
    // model's quality and overstate its reliability's effect on quality. Reliability is
    // reported separately as failed/passRate.
    meanScore,
    passRate: results.length === 0 ? 0 : results.filter((r) => r.pass).length / results.length,
    scoreSd,
    // Infinity below two cases: a single case has no measurable spread, which is not the same
    // as being perfectly precise. Treating 0 spread as 0 uncertainty would let one lucky
    // render authorise a model swap.
    standardError: scores.length < 2 ? Number.POSITIVE_INFINITY : scoreSd / Math.sqrt(scores.length),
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
    repeats: results[0]?.runs ?? 1,
    byWorkflow,
  };
}

export interface WorkflowDelta {
  scoreDelta: number;
  passRateDelta: number;
  candidateCases: number;
  baselineCases: number;
  /** Combined uncertainty of the two means. A gap smaller than this is not a finding. */
  noiseFloor: number;
  exceedsNoise: boolean;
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
    const scoreDelta = (c?.meanScore ?? 0) - (b?.meanScore ?? 0);
    // Combined standard error of the two means.
    const noiseFloor = Math.sqrt((c?.standardError ?? Infinity) ** 2 + (b?.standardError ?? Infinity) ** 2);
    byWorkflow[w] = {
      scoreDelta,
      passRateDelta: (c?.passRate ?? 0) - (b?.passRate ?? 0),
      candidateCases: c?.cases ?? 0,
      baselineCases: b?.cases ?? 0,
      noiseFloor,
      exceedsNoise: Math.abs(scoreDelta) > noiseFloor,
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

/** What the harness knows about its own judge. Defaults to the safe answer: nothing. */
const UNVALIDATED_JUDGE: Pick<JudgeAgreement, "status" | "note"> = {
  status: "unvalidated",
  note: "judge agreement not measured",
};

/**
 * `promote` — a real win, outside the noise, on enough cases, at no extra cost, scored by a
 *             judge that has been checked against human ratings.
 * `labs`    — something worth trying that a person should decide on.
 * `reject`  — no qualifying win. The incumbent stays; this is the default outcome.
 *
 * Every downgrade is recorded in `reasons`, so a "labs" verdict says which guard stopped it.
 */
export function promotionVerdict(
  c: Comparison,
  rules: PromotionRules,
  judge: { status: JudgeStatus; note: string } = UNVALIDATED_JUDGE,
): { verdict: Verdict; reasons: string[] } {
  const reasons: string[] = [];

  // A win only counts if both sides ran enough cases for the margin to mean anything.
  const hasEnoughCases = (d: WorkflowDelta) =>
    d.candidateCases >= rules.minCasesPerWorkflow && d.baselineCases >= rules.minCasesPerWorkflow;

  const gains = Object.entries(c.byWorkflow).filter(([, d]) => d.scoreDelta >= rules.minScoreGain);
  const thin = gains.filter(([, d]) => !hasEnoughCases(d));
  const measured = gains.filter(([, d]) => hasEnoughCases(d));
  const noisy = measured.filter(([, d]) => !d.exceedsNoise);
  const credible = measured.filter(([, d]) => d.exceedsNoise);

  for (const [w, d] of credible) reasons.push(`${w}: +${d.scoreDelta.toFixed(3)} QC over ${d.candidateCases} cases`);
  for (const [w, d] of thin)
    reasons.push(`${w}: +${d.scoreDelta.toFixed(3)} QC but only ${Math.min(d.candidateCases, d.baselineCases)} cases — too few to promote on (sample below ${rules.minCasesPerWorkflow})`);
  for (const [w, d] of noisy)
    reasons.push(`${w}: +${d.scoreDelta.toFixed(3)} QC is inside the noise (spread implies ±${d.noiseFloor.toFixed(3)}) — not a finding`);

  if (credible.length === 0) {
    if (thin.length === 0 && noisy.length === 0)
      reasons.push(`no workflow gained the required +${rules.minScoreGain} QC — incumbent stays`);
    return { verdict: thin.length + noisy.length > 0 ? "labs" : "reject", reasons };
  }

  // A model that wins three workflows and quietly loses a fourth is not a drop-in upgrade:
  // promoting it as the global default trades away a workflow nobody agreed to trade.
  const regressionLimit = rules.maxScoreRegression ?? rules.minScoreGain;
  const regressions = Object.entries(c.byWorkflow).filter(
    ([, d]) => hasEnoughCases(d) && d.scoreDelta <= -regressionLimit && d.exceedsNoise,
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

  // The scores come from an LLM judge. Selecting models by them selects for what the judge
  // likes; unless the judge has been checked against human ratings, that is a claim about
  // Gemini, not about renders. An unverified judge cannot authorise an automatic swap.
  if (judge.status !== "validated") {
    reasons.push(`judge ${judge.status}: ${judge.note} — rate a subset by hand before promoting`);
    return { verdict: "labs", reasons };
  }

  if (c.costDelta < 0) reasons.push(`and costs $${Math.abs(c.costDelta).toFixed(4)} less per case`);
  return { verdict: "promote", reasons };
}
