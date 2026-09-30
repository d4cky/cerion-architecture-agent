import { describe, it, expect } from "vitest";
import { ENHANCE_STEP, MODEL_SPECS } from "../models/registry";
import { CHEAPEST_RUN_USD, costUsdFor } from "../models/costs";
import { worstCaseCostUsd } from "../serverAdapters";
import { worstCaseCredits, type selectAdapters } from "../orchestrator";

type Adapter = Parameters<typeof selectAdapters>[1][number];

describe("costUsdFor (server-side cost table)", () => {
  it("prices every model and the 4K step, and nothing it doesn't run", () => {
    for (const spec of MODEL_SPECS) expect(costUsdFor(spec.id), spec.id).toBeGreaterThan(0);
    expect(costUsdFor(ENHANCE_STEP.id)).toBeGreaterThan(0);
    expect(costUsdFor("unknown-model")).toBe(0);
    expect(costUsdFor(null)).toBe(0);
  });

  it("knows the cheapest run", () => {
    expect(CHEAPEST_RUN_USD).toBe(Math.min(...MODEL_SPECS.map((s) => costUsdFor(s.id))));
  });
});

describe("worst cases", () => {
  const stub = (id: string, credits: number): Adapter => ({
    id,
    supports: () => true,
    estimateCredits: () => credits,
    generate: async () => {
      throw new Error("not called");
    },
  });
  const adapters = [stub("nano-banana-pro", 15), stub("seedream-4.5", 3)];
  const input = { instruction: "x", inputType: "photoreal_edit" as const, resolution: "draft" as const, sourceImageUrl: "s" };

  it("in dollars: every model the orchestrator would select, plus QC, for one attempt", () => {
    // quality mode fans out across both; cost mode picks the single cheapest.
    expect(worstCaseCostUsd({ ...input, mode: "quality" }, adapters)).toBeCloseTo(0.15 + 0.03 + 2 * 0.002);
    expect(worstCaseCostUsd({ ...input, mode: "cost" }, adapters)).toBeCloseTo(0.03 + 0.002);
  });

  it("in credits: the same selection, at credit prices", () => {
    expect(worstCaseCredits({ ...input, mode: "quality" }, adapters)).toBe(18);
    expect(worstCaseCredits({ ...input, mode: "cost" }, adapters)).toBe(3);
  });
});
