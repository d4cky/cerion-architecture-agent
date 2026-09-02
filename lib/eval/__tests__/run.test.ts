import { describe, it, expect, vi } from "vitest";
import { runEval } from "../run";
import type { GoldenCase } from "../types";

const cases: GoldenCase[] = [
  { id: "a", workflow: "photoreal_edit", instruction: "warmer light", sourceImageUrl: "https://e/a.png" },
  { id: "b", workflow: "text_to_image", instruction: "a brick library" },
];

const ok = {
  generate: async () => ({ imageUrl: "https://e/out.png", latencyMs: 120, costUsd: 0.03 }),
  grade: async () => ({ score: 0.82, pass: true }),
};

describe("runEval", () => {
  it("runs every case and reports one result each, in order", async () => {
    const results = await runEval(cases, { ...ok, modelCostUsd: 0.03 });
    expect(results.map((r) => r.caseId)).toEqual(["a", "b"]);
    expect(results.every((r) => r.ok)).toBe(true);
  });

  it("carries each case's workflow onto its result, so the scorecard can group them", async () => {
    const results = await runEval(cases, { ...ok, modelCostUsd: 0.03 });
    expect(results.map((r) => r.workflow)).toEqual(["photoreal_edit", "text_to_image"]);
  });

  it("keeps going when one case fails — a paid run must not abort halfway", async () => {
    let n = 0;
    const flaky = {
      ...ok,
      modelCostUsd: 0.03,
      generate: async () => {
        if (n++ === 0) throw new Error("model exploded");
        return { imageUrl: "https://e/out.png", latencyMs: 100, costUsd: 0.03 };
      },
    };
    const results = await runEval(cases, flaky);
    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({ ok: false, pass: false, score: 0 });
    expect(results[0].error).toContain("model exploded");
    expect(results[1].ok).toBe(true);
  });

  it("books the model's price for a failed generation, so a budget is never understated", async () => {
    const boom = { ...ok, modelCostUsd: 0.15, generate: async () => { throw new Error("x"); } };
    const [r] = await runEval([cases[0]], boom);
    expect(r.costUsd).toBe(0.15);
  });

  it("treats an ungradeable render as a failure — an unscored case cannot be compared", async () => {
    const noGrade = { ...ok, modelCostUsd: 0.03, grade: async () => { throw new Error("qc down"); } };
    const [r] = await runEval([cases[0]], noGrade);
    expect(r.ok).toBe(false);
    expect(r.error).toContain("qc down");
    // It generated, so the generation was billed at its reported cost.
    expect(r.costUsd).toBe(0.03);
  });

  it("reports progress for each case as it completes", async () => {
    const onCase = vi.fn();
    await runEval(cases, { ...ok, modelCostUsd: 0.03 }, onCase);
    expect(onCase).toHaveBeenCalledTimes(2);
    expect(onCase.mock.calls[0][0]).toMatchObject({ caseId: "a" });
  });
});

// Diffusion models are stochastic: one render per case makes a small margin indistinguishable
// from sampling noise. Repeats are how the harness measures the noise instead of ignoring it.
describe("runEval repeats", () => {
  const cases2: GoldenCase[] = [cases[0]];

  it("runs each case the requested number of times", async () => {
    let calls = 0;
    await runEval(cases2, {
      modelCostUsd: 0.03,
      generate: async () => { calls++; return { imageUrl: "https://e/o.png", latencyMs: 10, costUsd: 0.03 }; },
      grade: async () => ({ score: 0.8, pass: true }),
    }, undefined, 3);
    expect(calls).toBe(3);
  });

  it("reports the mean of the repeats and their spread", async () => {
    const scores = [0.6, 0.8, 1.0];
    let i = 0;
    const [r] = await runEval(cases2, {
      modelCostUsd: 0.03,
      generate: async () => ({ imageUrl: "https://e/o.png", latencyMs: 10, costUsd: 0.03 }),
      grade: async () => ({ score: scores[i++], pass: true }),
    }, undefined, 3);
    expect(r.score).toBeCloseTo(0.8);
    expect(r.scoreSd).toBeCloseTo(0.163, 2);
    expect(r.runs).toBe(3);
    expect(r.okRuns).toBe(3);
  });

  it("keeps a case usable when only some repeats fail, and bills every attempt", async () => {
    let i = 0;
    const [r] = await runEval(cases2, {
      modelCostUsd: 0.03,
      generate: async () => {
        if (i++ === 0) throw new Error("flaked");
        return { imageUrl: "https://e/o.png", latencyMs: 10, costUsd: 0.03 };
      },
      grade: async () => ({ score: 0.9, pass: true }),
    }, undefined, 3);
    expect(r.ok).toBe(true);
    expect(r.okRuns).toBe(2);
    expect(r.score).toBeCloseTo(0.9);
    expect(r.costUsd).toBeCloseTo(0.09); // the failed attempt is charged at the model price
  });

  it("fails the case only when every repeat fails", async () => {
    const [r] = await runEval(cases2, {
      modelCostUsd: 0.03,
      generate: async () => { throw new Error("always"); },
      grade: async () => ({ score: 1, pass: true }),
    }, undefined, 2);
    expect(r.ok).toBe(false);
    expect(r.okRuns).toBe(0);
  });

  it("leaves the spread undefined when there is only one run to spread", async () => {
    const [r] = await runEval(cases2, { ...ok, modelCostUsd: 0.03 });
    expect(r.runs).toBe(1);
    expect(r.scoreSd).toBeUndefined();
  });
});
