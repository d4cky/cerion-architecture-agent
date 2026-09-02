import { describe, it, expect } from "vitest";
import { renderScorecard, renderComparison } from "../report";
import { buildScorecard, compareToBaseline, promotionVerdict } from "../scorecard";
import type { CaseResult } from "../types";

const r = (over: Partial<CaseResult> = {}): CaseResult => ({
  caseId: "c1", workflow: "photoreal_edit", ok: true, score: 0.8, pass: true,
  costUsd: 0.03, latencyMs: 1000, runs: 1, okRuns: 1, ...over,
});

describe("renderScorecard", () => {
  const card = buildScorecard("fal-ai/x", "Model X", [r(), r({ caseId: "c2", workflow: "lineart_render", score: 0.6, pass: false })]);

  it("names the model and its total cost so a run is auditable", () => {
    const md = renderScorecard(card);
    expect(md).toContain("Model X");
    expect(md).toContain("fal-ai/x");
    expect(md).toContain("0.06");
  });

  it("breaks the result down per workflow", () => {
    const md = renderScorecard(card);
    expect(md).toContain("photoreal_edit");
    expect(md).toContain("lineart_render");
  });

  it("surfaces failures rather than burying them", () => {
    const withFail = buildScorecard("fal-ai/x", "Model X", [r({ ok: false, pass: false, error: "timed out" })]);
    expect(renderScorecard(withFail)).toMatch(/fail/i);
  });
});

describe("renderComparison", () => {
  it("states the verdict and the reasons behind it", () => {
    const cand = buildScorecard("new", "New", [r({ score: 0.9 }), r({ caseId: "c2", score: 0.9 })]);
    const base = buildScorecard("old", "Old", [r({ score: 0.7 }), r({ caseId: "c2", score: 0.7 })]);
    const cmp = compareToBaseline(cand, base);
    const md = renderComparison(cmp, promotionVerdict(cmp, { minScoreGain: 0.05, minCasesPerWorkflow: 2 }, { status: "validated", note: "" }));
    expect(md).toMatch(/promote/i);
    expect(md).toContain("photoreal_edit");
  });

  it("shows a regression with its sign intact", () => {
    const cand = buildScorecard("new", "New", [r({ score: 0.4 })]);
    const base = buildScorecard("old", "Old", [r({ score: 0.9 })]);
    const cmp = compareToBaseline(cand, base);
    expect(renderComparison(cmp, promotionVerdict(cmp, { minScoreGain: 0.05, minCasesPerWorkflow: 1 })))
      .toContain("-0.5");
  });
});

describe("report surfaces uncertainty", () => {
  it("shows the spread alongside the mean, so a number is never read as precise", () => {
    const card = buildScorecard("m", "M", [
      r({ caseId: "a", score: 0.9 }), r({ caseId: "b", score: 0.5 }),
    ]);
    expect(renderScorecard(card)).toContain("±");
  });

  it("states how many repeats produced the numbers", () => {
    const card = buildScorecard("m", "M", [r({ runs: 3, okRuns: 3 })]);
    expect(renderScorecard(card)).toMatch(/3 repeats?/i);
  });

  it("names the judge's status in a comparison, since the verdict depends on it", () => {
    const cand = buildScorecard("new", "New", [r({ score: 0.9 }), r({ caseId: "c2", score: 0.9 })]);
    const base = buildScorecard("old", "Old", [r({ score: 0.7 }), r({ caseId: "c2", score: 0.7 })]);
    const cmp = compareToBaseline(cand, base);
    const md = renderComparison(cmp, promotionVerdict(cmp, { minScoreGain: 0.05, minCasesPerWorkflow: 2 }),
      { n: 6, meanAbsError: 0.04, rankCorrelation: 0.91, status: "validated", note: "agrees" });
    expect(md).toMatch(/judge/i);
    expect(md).toContain("0.91");
  });
});
