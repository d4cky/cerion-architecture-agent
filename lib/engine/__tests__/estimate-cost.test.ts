import { describe, it, expect } from "vitest";
import { estimateLoopCost, ALL_ADAPTERS } from "../adapters";

const [nanoId, seedreamId] = ALL_ADAPTERS.map((a) => a.id);

describe("estimateLoopCost", () => {
  it("returns 0 for unknown model IDs", () => {
    expect(estimateLoopCost({ modelIds: ["unknown-model"], resolution: "draft" })).toBe(0);
  });

  it("returns single model cost (Seedream draft ~0.03)", () => {
    expect(estimateLoopCost({ modelIds: [seedreamId], resolution: "draft" })).toBeCloseTo(0.03);
  });

  it("returns single model cost (Nano draft ~0.15)", () => {
    expect(estimateLoopCost({ modelIds: [nanoId], resolution: "draft" })).toBeCloseTo(0.15);
  });

  it("sums costs for multiple models", () => {
    const total = estimateLoopCost({ modelIds: [nanoId, seedreamId], resolution: "draft" });
    expect(total).toBeCloseTo(0.18);
  });

  it("multiplies by count", () => {
    const total = estimateLoopCost({ modelIds: [seedreamId], resolution: "draft", count: 3 });
    expect(total).toBeCloseTo(0.09);
  });

  it("count defaults to 1", () => {
    const withCount = estimateLoopCost({ modelIds: [nanoId], resolution: "draft", count: 1 });
    const withoutCount = estimateLoopCost({ modelIds: [nanoId], resolution: "draft" });
    expect(withCount).toBe(withoutCount);
  });
});

describe("worstCaseCostUsd", () => {
  it("sums every model the orchestrator would select, plus QC, for one attempt", async () => {
    const { worstCaseCostUsd } = await import("@/lib/engine/orchestrator");
    const stub = (id: string, cost: number) => ({
      id,
      supports: () => true,
      estimateCostUsd: () => cost,
      generate: async () => {
        throw new Error("not called");
      },
    });
    const adapters = [stub("nano-banana-pro", 0.15), stub("seedream-4.5", 0.03)];
    const input = { instruction: "x", inputType: "photoreal_edit" as const, resolution: "draft" as const, sourceImageUrl: "s" };
    // quality mode fans out across both; cost mode picks the single cheapest.
    expect(worstCaseCostUsd({ ...input, mode: "quality" }, adapters)).toBeCloseTo(0.15 + 0.03 + 2 * 0.002);
    expect(worstCaseCostUsd({ ...input, mode: "cost" }, adapters)).toBeCloseTo(0.03 + 0.002);
  });
});
