import { describe, it, expect } from "vitest";
import { buildScorecard, compareToBaseline, promotionVerdict } from "../scorecard";
import type { CaseResult } from "../types";

const r = (over: Partial<CaseResult> = {}): CaseResult => ({
  caseId: "c1", workflow: "photoreal_edit", ok: true, score: 0.8, pass: true,
  costUsd: 0.03, latencyMs: 1000, runs: 1, okRuns: 1, ...over,
});

describe("buildScorecard", () => {
  it("averages score over successful runs only, so failures can't flatter the mean", () => {
    const s = buildScorecard("m1", "Model One", [r({ score: 0.9 }), r({ caseId: "c2", ok: false, score: 0 })]);
    expect(s.meanScore).toBeCloseTo(0.9);
    expect(s.failed).toBe(1);
    expect(s.ok).toBe(1);
  });

  it("counts a failed generation against the pass rate", () => {
    const s = buildScorecard("m1", "Model One", [r({ pass: true }), r({ caseId: "c2", ok: false, pass: false, score: 0 })]);
    expect(s.passRate).toBeCloseTo(0.5);
  });

  it("sums cost across every attempt, failures included — they were still billed", () => {
    const s = buildScorecard("m1", "Model One", [r({ costUsd: 0.03 }), r({ caseId: "c2", ok: false, costUsd: 0.03 })]);
    expect(s.totalCostUsd).toBeCloseTo(0.06);
  });

  it("breaks results down per workflow", () => {
    const s = buildScorecard("m1", "Model One", [
      r({ workflow: "photoreal_edit", score: 0.9 }),
      r({ caseId: "c2", workflow: "lineart_render", score: 0.5, pass: false }),
    ]);
    expect(s.byWorkflow.photoreal_edit.meanScore).toBeCloseTo(0.9);
    expect(s.byWorkflow.lineart_render.passRate).toBe(0);
  });

  it("reports a zero mean rather than NaN when every case failed", () => {
    const s = buildScorecard("m1", "Model One", [r({ ok: false, score: 0, pass: false })]);
    expect(s.meanScore).toBe(0);
  });
});

describe("compareToBaseline", () => {
  const base = buildScorecard("old", "Old", [r({ score: 0.70, costUsd: 0.03 })]);

  it("reports the score delta and the cost delta", () => {
    const cand = buildScorecard("new", "New", [r({ score: 0.80, costUsd: 0.05 })]);
    const c = compareToBaseline(cand, base);
    expect(c.scoreDelta).toBeCloseTo(0.10);
    expect(c.costDelta).toBeCloseTo(0.02);
  });

  it("reports per-workflow deltas, since a model can win in one workflow and lose another", () => {
    const cand = buildScorecard("new", "New", [
      r({ score: 0.9 }),
      r({ caseId: "c2", workflow: "lineart_render", score: 0.2 }),
    ]);
    const baseline = buildScorecard("old", "Old", [
      r({ score: 0.5 }),
      r({ caseId: "c2", workflow: "lineart_render", score: 0.8 }),
    ]);
    const c = compareToBaseline(cand, baseline);
    expect(c.byWorkflow.photoreal_edit.scoreDelta).toBeCloseTo(0.4);
    expect(c.byWorkflow.lineart_render.scoreDelta).toBeCloseTo(-0.6);
  });
});

describe("promotionVerdict", () => {
  const rules = { minScoreGain: 0.05, minCasesPerWorkflow: 2 };
  // An automatic promotion requires a judge someone has checked; these cases are about the
  // other guards, so they assert a validated judge explicitly.
  const VALIDATED = { status: "validated" as const, note: "agrees with human ratings" };
  const many = (n: number, over: Partial<CaseResult>) =>
    Array.from({ length: n }, (_, i) => r({ caseId: `c${i}`, ...over }));

  it("promotes a model that wins by more than the margin at no extra cost", () => {
    const cand = buildScorecard("new", "New", many(3, { score: 0.85, costUsd: 0.03 }));
    const base = buildScorecard("old", "Old", many(3, { score: 0.70, costUsd: 0.03 }));
    expect(promotionVerdict(compareToBaseline(cand, base), rules, VALIDATED).verdict).toBe("promote");
  });

  it("rejects a model that is merely as good — newer is not a reason on its own", () => {
    const cand = buildScorecard("new", "New", many(3, { score: 0.71, costUsd: 0.03 }));
    const base = buildScorecard("old", "Old", many(3, { score: 0.70, costUsd: 0.03 }));
    expect(promotionVerdict(compareToBaseline(cand, base), rules).verdict).toBe("reject");
  });

  it("holds a model that wins on quality but costs more in Labs rather than promoting it", () => {
    const cand = buildScorecard("new", "New", many(3, { score: 0.90, costUsd: 0.20 }));
    const base = buildScorecard("old", "Old", many(3, { score: 0.70, costUsd: 0.03 }));
    const v = promotionVerdict(compareToBaseline(cand, base), rules);
    expect(v.verdict).toBe("labs");
    expect(v.reasons.join(" ")).toMatch(/cost/i);
  });

  it("refuses to promote on a workflow with too few cases to mean anything", () => {
    const cand = buildScorecard("new", "New", many(1, { score: 0.95, costUsd: 0.03 }));
    const base = buildScorecard("old", "Old", many(1, { score: 0.50, costUsd: 0.03 }));
    const v = promotionVerdict(compareToBaseline(cand, base), rules);
    expect(v.verdict).not.toBe("promote");
    expect(v.reasons.join(" ")).toMatch(/too few|sample/i);
  });

  it("will not silently promote a model that regresses in another workflow", () => {
    // The trap: a model that wins big on three workflows and quietly loses one. Promoting it
    // as the global default trades away a workflow nobody agreed to trade.
    const cand = buildScorecard("new", "New", [
      ...many(3, { workflow: "photoreal_edit", score: 0.90 }),
      ...many(3, { workflow: "lineart_render", score: 0.45 }).map((r, i) => ({ ...r, caseId: `l${i}` })),
    ]);
    const base = buildScorecard("old", "Old", [
      ...many(3, { workflow: "photoreal_edit", score: 0.70 }),
      ...many(3, { workflow: "lineart_render", score: 0.85 }).map((r, i) => ({ ...r, caseId: `l${i}` })),
    ]);
    const v = promotionVerdict(compareToBaseline(cand, base), rules);
    expect(v.verdict).toBe("labs");
    expect(v.reasons.join(" ")).toMatch(/regress/i);
    expect(v.reasons.join(" ")).toContain("lineart_render");
  });

  it("ignores a regression too small to be meaningful", () => {
    const cand = buildScorecard("new", "New", [
      ...many(3, { workflow: "photoreal_edit", score: 0.90 }),
      ...many(3, { workflow: "lineart_render", score: 0.799 }).map((r, i) => ({ ...r, caseId: `l${i}` })),
    ]);
    const base = buildScorecard("old", "Old", [
      ...many(3, { workflow: "photoreal_edit", score: 0.70 }),
      ...many(3, { workflow: "lineart_render", score: 0.80 }).map((r, i) => ({ ...r, caseId: `l${i}` })),
    ]);
    expect(promotionVerdict(compareToBaseline(cand, base), rules, VALIDATED).verdict).toBe("promote");
  });

  it("always explains itself", () => {
    const cand = buildScorecard("new", "New", many(3, { score: 0.85 }));
    const base = buildScorecard("old", "Old", many(3, { score: 0.70 }));
    expect(promotionVerdict(compareToBaseline(cand, base), rules).reasons.length).toBeGreaterThan(0);
  });
});

describe("noise floor", () => {
  const rules = { minScoreGain: 0.05, minCasesPerWorkflow: 2 };
  const spread = (scores: number[]) =>
    scores.map((s, i) => r({ caseId: `c${i}`, score: s }));

  it("reports the spread of case scores and the resulting standard error", () => {
    const s = buildScorecard("m", "M", spread([0.9, 0.5, 0.9, 0.5]));
    expect(s.byWorkflow.photoreal_edit.scoreSd).toBeCloseTo(0.2, 2);
    expect(s.byWorkflow.photoreal_edit.standardError).toBeCloseTo(0.1, 2);
  });

  it("treats a single-case workflow as immeasurably noisy rather than perfectly precise", () => {
    const s = buildScorecard("m", "M", spread([0.9]));
    expect(s.byWorkflow.photoreal_edit.standardError).toBe(Infinity);
  });

  it("refuses a win that sits inside the noise, even past the margin", () => {
    // +0.10 looks like a win, but both models swing ±0.2 between cases.
    const cand = buildScorecard("new", "New", spread([0.9, 0.5, 0.9, 0.5]));
    const base = buildScorecard("old", "Old", spread([0.8, 0.4, 0.8, 0.4]));
    const cmp = compareToBaseline(cand, base);
    expect(cmp.byWorkflow.photoreal_edit.scoreDelta).toBeCloseTo(0.1);
    expect(cmp.byWorkflow.photoreal_edit.exceedsNoise).toBe(false);
    const v = promotionVerdict(cmp, rules);
    expect(v.verdict).not.toBe("promote");
    expect(v.reasons.join(" ")).toMatch(/noise/i);
  });

  it("accepts a win that clears the noise", () => {
    const cand = buildScorecard("new", "New", spread([0.90, 0.88, 0.92, 0.90]));
    const base = buildScorecard("old", "Old", spread([0.70, 0.68, 0.72, 0.70]));
    const cmp = compareToBaseline(cand, base);
    expect(cmp.byWorkflow.photoreal_edit.exceedsNoise).toBe(true);
    expect(promotionVerdict(cmp, rules, { status: "validated", note: "" }).verdict).toBe("promote");
  });
});

describe("judge validation gate", () => {
  const rules = { minScoreGain: 0.05, minCasesPerWorkflow: 2 };
  const clearWin = () => {
    const cand = buildScorecard("new", "New", [0.90, 0.88, 0.92, 0.90].map((s, i) => r({ caseId: `c${i}`, score: s })));
    const base = buildScorecard("old", "Old", [0.70, 0.68, 0.72, 0.70].map((s, i) => r({ caseId: `c${i}`, score: s })));
    return compareToBaseline(cand, base);
  };

  it("will not auto-promote on a judge nobody has checked", () => {
    const v = promotionVerdict(clearWin(), rules, { status: "unvalidated", note: "no human ratings" });
    expect(v.verdict).toBe("labs");
    expect(v.reasons.join(" ")).toMatch(/judge|human/i);
  });

  it("will not auto-promote on a judge that disagrees with humans", () => {
    const v = promotionVerdict(clearWin(), rules, { status: "weak", note: "ranks cases differently" });
    expect(v.verdict).toBe("labs");
  });

  it("promotes when the judge has been validated", () => {
    expect(promotionVerdict(clearWin(), rules, { status: "validated", note: "agrees" }).verdict).toBe("promote");
  });

  it("still rejects a non-win regardless of how good the judge is", () => {
    const cand = buildScorecard("new", "New", [r({ score: 0.70 }), r({ caseId: "c2", score: 0.70 })]);
    const base = buildScorecard("old", "Old", [r({ score: 0.70 }), r({ caseId: "c2", score: 0.70 })]);
    expect(promotionVerdict(compareToBaseline(cand, base), rules, { status: "validated", note: "" }).verdict).toBe("reject");
  });
});
