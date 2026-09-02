import { describe, it, expect } from "vitest";
import { parseHumanRatings, judgeAgreement, JUDGE_MAX_ERROR, JUDGE_MIN_CORRELATION } from "../human";
import type { CaseResult } from "../types";

const r = (caseId: string, score: number): CaseResult => ({
  caseId, workflow: "photoreal_edit", ok: true, score, pass: score >= 0.75,
  costUsd: 0.03, latencyMs: 100, runs: 1, okRuns: 1,
});

describe("parseHumanRatings", () => {
  it("reads case ratings", () => {
    const m = parseHumanRatings([{ caseId: "a", score: 0.8 }]);
    expect(m.get("a")).toBe(0.8);
  });

  it("rejects a score outside 0..1, which would silently skew agreement", () => {
    expect(() => parseHumanRatings([{ caseId: "a", score: 8 }])).toThrow();
    expect(() => parseHumanRatings([{ caseId: "a", score: -1 }])).toThrow();
  });

  it("rejects duplicate ratings for one case", () => {
    expect(() => parseHumanRatings([{ caseId: "a", score: 0.8 }, { caseId: "a", score: 0.2 }])).toThrow(/duplicate/i);
  });
});

describe("judgeAgreement", () => {
  it("reports the judge validated when it tracks human scores closely", () => {
    const results = [r("a", 0.9), r("b", 0.7), r("c", 0.5), r("d", 0.3)];
    const human = parseHumanRatings([
      { caseId: "a", score: 0.88 }, { caseId: "b", score: 0.72 },
      { caseId: "c", score: 0.52 }, { caseId: "d", score: 0.28 },
    ]);
    const a = judgeAgreement(results, human);
    expect(a.n).toBe(4);
    expect(a.meanAbsError).toBeLessThan(JUDGE_MAX_ERROR);
    expect(a.rankCorrelation).toBeGreaterThan(JUDGE_MIN_CORRELATION);
    expect(a.status).toBe("validated");
  });

  it("flags a judge that ranks cases backwards, however small its error", () => {
    const results = [r("a", 0.9), r("b", 0.7), r("c", 0.5), r("d", 0.3)];
    const human = parseHumanRatings([
      { caseId: "a", score: 0.3 }, { caseId: "b", score: 0.5 },
      { caseId: "c", score: 0.7 }, { caseId: "d", score: 0.9 },
    ]);
    const a = judgeAgreement(results, human);
    expect(a.rankCorrelation).toBeLessThan(0);
    expect(a.status).toBe("weak");
  });

  it("flags a judge whose scores are systematically off even when the ranking holds", () => {
    const results = [r("a", 0.95), r("b", 0.90), r("c", 0.85), r("d", 0.80)];
    const human = parseHumanRatings([
      { caseId: "a", score: 0.45 }, { caseId: "b", score: 0.40 },
      { caseId: "c", score: 0.35 }, { caseId: "d", score: 0.30 },
    ]);
    const a = judgeAgreement(results, human);
    expect(a.rankCorrelation).toBeGreaterThan(0.9);
    expect(a.meanAbsError).toBeGreaterThan(JUDGE_MAX_ERROR);
    expect(a.status).toBe("weak");
  });

  it("is unvalidated when there are no human ratings at all", () => {
    expect(judgeAgreement([r("a", 0.9)], new Map()).status).toBe("unvalidated");
  });

  it("is unvalidated on too small a sample to mean anything", () => {
    const a = judgeAgreement([r("a", 0.9)], parseHumanRatings([{ caseId: "a", score: 0.9 }]));
    expect(a.status).toBe("unvalidated");
  });

  it("only scores cases that were both run and rated", () => {
    const human = parseHumanRatings([{ caseId: "a", score: 0.9 }, { caseId: "zz", score: 0.1 }]);
    expect(judgeAgreement([r("a", 0.9)], human).n).toBe(1);
  });
});
