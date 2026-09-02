/**
 * Validating the judge.
 *
 * The harness scores renders with Gemini, then picks models by those scores — so it selects for
 * what Gemini likes, which is not the same as what an architect will accept. That circularity
 * can't be removed: Gemini is the only judge that scales. It can be *contained*, by measuring
 * the judge against human ratings on a subset and refusing to let an unvalidated judge
 * authorise an automatic promotion.
 *
 * Two ways a judge can be wrong, and both matter:
 *  - it ranks cases wrongly (correlation) — fatal, since model choice is a ranking problem
 *  - it ranks correctly but is miscalibrated (error) — survivable for ranking, but it makes
 *    the pass threshold meaningless, and the pass rate is half the scorecard
 */
import { z } from "zod";
import type { CaseResult } from "./types";

/** Mean absolute error above which the judge's absolute scores aren't trustworthy. */
export const JUDGE_MAX_ERROR = 0.15;
/** Rank correlation below which the judge isn't ordering cases the way a human would. */
export const JUDGE_MIN_CORRELATION = 0.6;
/** Fewer rated cases than this and agreement is an anecdote about the judge. */
export const JUDGE_MIN_SAMPLE = 4;

const ratingSchema = z.object({
  caseId: z.string().min(1),
  /** Same 0..1 scale as QC, so the two are directly comparable. */
  score: z.number().min(0).max(1),
  note: z.string().optional(),
});

export function parseHumanRatings(raw: unknown): Map<string, number> {
  const rows = z.array(ratingSchema).parse(raw);
  const map = new Map<string, number>();
  for (const row of rows) {
    if (map.has(row.caseId)) throw new Error(`human ratings: duplicate rating for "${row.caseId}"`);
    map.set(row.caseId, row.score);
  }
  return map;
}

export type JudgeStatus = "validated" | "weak" | "unvalidated";

export interface JudgeAgreement {
  /** Cases that were both run and rated. */
  n: number;
  meanAbsError: number;
  rankCorrelation: number;
  status: JudgeStatus;
  note: string;
}

/** Spearman's rho — agreement on ordering, which is what model choice actually depends on. */
function spearman(a: number[], b: number[]): number {
  const rank = (xs: number[]) => {
    const order = xs.map((v, i) => [v, i] as const).sort((x, y) => x[0] - y[0]);
    const ranks = new Array(xs.length).fill(0);
    for (let i = 0; i < order.length; ) {
      let j = i;
      while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
      const shared = (i + j) / 2 + 1; // average rank for ties
      for (let k = i; k <= j; k++) ranks[order[k][1]] = shared;
      i = j + 1;
    }
    return ranks;
  };
  const ra = rank(a);
  const rb = rank(b);
  const n = a.length;
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / n;
  const ma = mean(ra);
  const mb = mean(rb);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (ra[i] - ma) * (rb[i] - mb);
    da += (ra[i] - ma) ** 2;
    db += (rb[i] - mb) ** 2;
  }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}

export function judgeAgreement(results: CaseResult[], human: Map<string, number>): JudgeAgreement {
  const paired = results
    .filter((r) => r.ok && human.has(r.caseId))
    .map((r) => ({ qc: r.score, human: human.get(r.caseId)! }));

  if (paired.length < JUDGE_MIN_SAMPLE) {
    return {
      n: paired.length,
      meanAbsError: 0,
      rankCorrelation: 0,
      status: "unvalidated",
      note:
        paired.length === 0
          ? "no human ratings — the judge is unverified, so promotion needs a person"
          : `only ${paired.length} rated cases (need ${JUDGE_MIN_SAMPLE}) — not enough to validate the judge`,
    };
  }

  const meanAbsError = paired.reduce((s, p) => s + Math.abs(p.qc - p.human), 0) / paired.length;
  const rankCorrelation = spearman(paired.map((p) => p.qc), paired.map((p) => p.human));

  const ranksWell = rankCorrelation >= JUDGE_MIN_CORRELATION;
  const calibrated = meanAbsError <= JUDGE_MAX_ERROR;
  if (ranksWell && calibrated)
    return { n: paired.length, meanAbsError, rankCorrelation, status: "validated", note: `agrees with human ratings on ${paired.length} cases` };

  const why = !ranksWell
    ? `ranks cases differently from humans (rho ${rankCorrelation.toFixed(2)} < ${JUDGE_MIN_CORRELATION})`
    : `mis-scores by ${meanAbsError.toFixed(2)} on average (> ${JUDGE_MAX_ERROR}), so the pass threshold means little`;
  return { n: paired.length, meanAbsError, rankCorrelation, status: "weak", note: why };
}
