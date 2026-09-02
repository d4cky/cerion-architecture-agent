import { describe, it, expect } from "vitest";
import { buildScorecard, compareToBaseline, promotionVerdict } from "../scorecard";
import type { CaseResult } from "../types";

const r = (over: Partial<CaseResult> = {}): CaseResult => ({
  caseId: "c1", workflow: "photoreal_edit", ok: true, score: 0.8, pass: true,
  costUsd: 0.03, latencyMs: 1000, ...over,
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
  const many = (n: number, over: Partial<CaseResult>) =>
    Array.from({ length: n }, (_, i) => r({ caseId: `c${i}`, ...over }));

  it("promotes a model that wins by more than the margin at no extra cost", () => {
    const cand = buildScorecard("new", "New", many(3, { score: 0.85, costUsd: 0.03 }));
    const base = buildScorecard("old", "Old", many(3, { score: 0.70, costUsd: 0.03 }));
    expect(promotionVerdict(compareToBaseline(cand, base), rules).verdict).toBe("promote");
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
    expect(promotionVerdict(compareToBaseline(cand, base), rules).verdict).toBe("promote");
  });

  it("always explains itself", () => {
    const cand = buildScorecard("new", "New", many(3, { score: 0.85 }));
    const base = buildScorecard("old", "Old", many(3, { score: 0.70 }));
    expect(promotionVerdict(compareToBaseline(cand, base), rules).reasons.length).toBeGreaterThan(0);
  });
});
