import { describe, it, expect } from "vitest";
import {
  validModelIds,
  buildSubmitOptions,
  statusBadge,
  truncatePrompt,
  freshGeneratorId,
  freshStyleId,
  type ImageGenerator,
} from "../generatorCard";

function gen(over: Partial<ImageGenerator> = {}): ImageGenerator {
  return {
    id: "g1",
    name: "Generator A",
    prompt: "glass tower",
    modelIds: ["fal-ai/nano-banana-pro"],
    aspectRatio: "16:9",
    seedreamSize: "landscape_16_9",
    brief: [],
    referenceImages: [],
    status: "idle",
    ...over,
  };
}

describe("validModelIds", () => {
  const supported = ["fal-ai/nano-banana-pro", "fal-ai/bytedance/seedream"];

  it("keeps only models supported by the current mode", () => {
    const g = gen({ modelIds: ["fal-ai/nano-banana-pro", "fal-ai/removed-model"] });
    expect(validModelIds(g, supported)).toEqual(["fal-ai/nano-banana-pro"]);
  });

  it("falls back to the default when nothing selected is supported — never empty", () => {
    const g = gen({ modelIds: ["fal-ai/removed-model"] });
    expect(validModelIds(g, supported, "fal-ai/nano-banana-pro")).toEqual(["fal-ai/nano-banana-pro"]);
  });

  it("returns [] only when there is no fallback at all", () => {
    expect(validModelIds(gen({ modelIds: [] }), supported)).toEqual([]);
  });
});

describe("buildSubmitOptions", () => {
  const base = { geometryLock: true, compile: true, bestOf: true };

  it("single model: cost mode, generator's own aspect ratio, no best-of", () => {
    const o = buildSubmitOptions(gen({ aspectRatio: "4:3" }), { ...base, modelIds: ["m1"] });
    expect(o).toMatchObject({ mode: "cost", aspectRatio: "4:3", bestOf: false, models: ["m1"], generatorId: "g1" });
    expect(o.batchId).toBeUndefined();
  });

  it("comparing: quality mode, seedream-derived aspect so all models share framing, best-of honoured", () => {
    const o = buildSubmitOptions(gen({ aspectRatio: "4:3", seedreamSize: "portrait_16_9" }), {
      ...base,
      modelIds: ["m1", "m2"],
    });
    expect(o).toMatchObject({ mode: "quality", aspectRatio: "9:16", bestOf: true });
  });

  it("comparing with best-of off keeps the compare grid", () => {
    const o = buildSubmitOptions(gen(), { ...base, bestOf: false, modelIds: ["m1", "m2"] });
    expect(o.bestOf).toBe(false);
  });

  it("batch runs carry batchId + generatorLabel; single runs don't", () => {
    const o = buildSubmitOptions(gen(), { ...base, modelIds: ["m1"], batchId: "b1", generatorLabel: "Generator A" });
    expect(o).toMatchObject({ batchId: "b1", generatorLabel: "Generator A" });
  });

  it("passes reference images and geometry lock through", () => {
    const g = gen({ referenceImages: [{ url: "https://r/1.png", name: "chair" }] });
    const o = buildSubmitOptions(g, { ...base, geometryLock: undefined, modelIds: ["m1"] });
    expect(o.referenceImageUrls).toEqual(["https://r/1.png"]);
    expect(o.geometryLock).toBeUndefined();
  });
});

describe("statusBadge", () => {
  it("board card status overrides the generator's own status", () => {
    expect(statusBadge("queued", "idle").label).toBe("Queued");
    expect(statusBadge("generating", "idle").label).toBe("Generating…");
  });
  it("maps every generator status", () => {
    expect(statusBadge(undefined, "running").label).toBe("Generating…");
    expect(statusBadge(undefined, "done").label).toBe("Done");
    expect(statusBadge(undefined, "error").label).toBe("Failed");
    expect(statusBadge(undefined, "idle").label).toBe("Ready");
  });
});

describe("truncatePrompt", () => {
  it("returns short prompts untouched and a placeholder for empty ones", () => {
    expect(truncatePrompt("hello")).toBe("hello");
    expect(truncatePrompt("   ")).toBe("No prompt yet — tap to write one");
  });
  it("truncates long prompts with an ellipsis", () => {
    const long = "x".repeat(100);
    expect(truncatePrompt(long)).toBe(`${"x".repeat(72)}…`);
  });
});

describe("id factories", () => {
  it("produce unique, prefixed ids", () => {
    expect(freshGeneratorId()).toMatch(/^generator-/);
    expect(freshStyleId()).toMatch(/^style-/);
    expect(freshGeneratorId()).not.toBe(freshGeneratorId());
  });
});
