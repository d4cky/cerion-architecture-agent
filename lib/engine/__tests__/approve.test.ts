import { describe, it, expect } from "vitest";
import { orchestrate } from "../orchestrator";
import type { GenerationInput, ModelResult, QcVerdict } from "../types";

const fakeResult = (modelId: string): ModelResult => ({
  modelId,
  imageUrl: "https://example.com/img.png",
  latencyMs: 100,
  costUsd: 0.1,
});

const passingGrade: QcVerdict = { score: 0.9, pass: true, reasons: [] };

describe("orchestrate mode/resolution passthrough", () => {
  it("passes resolution:final to adapters", async () => {
    const seen: GenerationInput[] = [];
    const out = await orchestrate(
      { instruction: "test", inputType: "photoreal_edit", mode: "quality", resolution: "final" },
      {},
      {
        adapters: [
          {
            id: "fake",
            supports: () => true,
            estimateCostUsd: () => 0.1,
            generate: async (input) => { seen.push(input); return fakeResult("fake"); },
          },
        ],
        grade: async () => passingGrade,
      },
    );
    expect(seen[0].resolution).toBe("final");
    expect(out.winner?.modelId).toBe("fake");
  });

  it("passes mode:latency and caps adapter selection at 2", async () => {
    const called: string[] = [];
    const makeAdapter = (id: string) => ({
      id,
      supports: () => true,
      estimateCostUsd: () => 0.1,
      generate: async (input: GenerationInput) => { called.push(id); return fakeResult(id); },
    });
    await orchestrate(
      { instruction: "test", inputType: "photoreal_edit", mode: "latency", resolution: "draft" },
      {},
      {
        adapters: [makeAdapter("a"), makeAdapter("b"), makeAdapter("c")],
        grade: async () => passingGrade,
      },
    );
    expect(called.length).toBe(2);
  });

  it("passes mode:cost and uses exactly 1 (cheapest) adapter", async () => {
    const called: string[] = [];
    await orchestrate(
      { instruction: "test", inputType: "photoreal_edit", mode: "cost", resolution: "draft" },
      {},
      {
        adapters: [
          { id: "expensive", supports: () => true, estimateCostUsd: () => 0.5,
            generate: async () => { called.push("expensive"); return fakeResult("expensive"); } },
          { id: "cheap", supports: () => true, estimateCostUsd: () => 0.01,
            generate: async () => { called.push("cheap"); return fakeResult("cheap"); } },
        ],
        grade: async () => passingGrade,
      },
    );
    expect(called).toEqual(["cheap"]);
  });
});
