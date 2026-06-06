import { describe, it, expect } from "vitest";
import { orchestrate } from "../orchestrator";
import type { ModelResult, QcVerdict } from "../types";
import type { ModelAdapter } from "../adapters";

const pass: QcVerdict = { score: 0.9, pass: true, reasons: [] };
const fakeGrade = async (): Promise<QcVerdict> => pass;

function countingAdapter(
  id: string,
  supportsType: (t: string, hasSource?: boolean) => boolean,
  cost = 0.1,
): ModelAdapter & { calls: string[] } {
  const calls: string[] = [];
  return {
    id,
    calls,
    supports: (t, hasSource) => supportsType(t, hasSource),
    estimateCostUsd: () => cost,
    generate: async (): Promise<ModelResult> => {
      calls.push(id);
      return { modelId: id, imageUrl: "https://example.com/img.png", latencyMs: 50, costUsd: cost };
    },
  };
}

const allTypes = () => true;
// Seedream: excluded from text_to_image unless a source image exists.
const seedreamSupports = (t: string, hasSource?: boolean) => t !== "text_to_image" || !!hasSource;
// Ideogram: text_to_image only, no source image.
const ideogramSupports = (t: string, hasSource?: boolean) => t === "text_to_image" && !hasSource;

describe("selectAdapters eligibility", () => {
  it("text_to_image without source: uses Ideogram + Nano, excludes Seedream", async () => {
    const nano    = countingAdapter("nano", allTypes);
    const ideogram = countingAdapter("ideogram", ideogramSupports);
    const seedream = countingAdapter("seedream", seedreamSupports);

    await orchestrate(
      { instruction: "glass tower", inputType: "text_to_image", mode: "quality", resolution: "draft" },
      {},
      { adapters: [nano, ideogram, seedream], grade: fakeGrade },
    );

    expect(nano.calls.length).toBeGreaterThan(0);
    expect(ideogram.calls.length).toBeGreaterThan(0);
    expect(seedream.calls).toHaveLength(0);
  });

  it("text_to_image WITH source image: uses Nano + Seedream, excludes Ideogram", async () => {
    const nano     = countingAdapter("nano", allTypes);
    const ideogram = countingAdapter("ideogram", ideogramSupports);
    const seedream = countingAdapter("seedream", seedreamSupports);

    await orchestrate(
      {
        instruction: "add glass facade",
        inputType: "text_to_image",
        mode: "quality",
        resolution: "draft",
        sourceImageUrl: "https://example.com/base.png",
      },
      {},
      { adapters: [nano, ideogram, seedream], grade: fakeGrade },
    );

    expect(nano.calls.length).toBeGreaterThan(0);
    expect(seedream.calls.length).toBeGreaterThan(0);
    expect(ideogram.calls).toHaveLength(0);
  });

  it("quality mode uses all eligible adapters", async () => {
    const a = countingAdapter("a", allTypes);
    const b = countingAdapter("b", allTypes);
    const c = countingAdapter("c", allTypes);

    await orchestrate(
      { instruction: "test", inputType: "photoreal_edit", mode: "quality", resolution: "draft" },
      {},
      { adapters: [a, b, c], grade: fakeGrade },
    );

    expect(a.calls.length).toBeGreaterThan(0);
    expect(b.calls.length).toBeGreaterThan(0);
    expect(c.calls.length).toBeGreaterThan(0);
  });

  it("latency mode caps selection at 2 adapters", async () => {
    const adapters = ["a", "b", "c", "d"].map((id) => countingAdapter(id, allTypes));
    await orchestrate(
      { instruction: "test", inputType: "photoreal_edit", mode: "latency", resolution: "draft" },
      {},
      { adapters, grade: fakeGrade },
    );
    const called = adapters.filter((a) => a.calls.length > 0);
    expect(called).toHaveLength(2);
  });

  it("cost mode uses exactly 1 adapter (cheapest by estimateCostUsd)", async () => {
    const expensive = countingAdapter("expensive", allTypes, 0.5);
    const mid       = countingAdapter("mid", allTypes, 0.2);
    const cheap     = countingAdapter("cheap", allTypes, 0.01);

    await orchestrate(
      { instruction: "test", inputType: "photoreal_edit", mode: "cost", resolution: "draft" },
      {},
      { adapters: [expensive, mid, cheap], grade: fakeGrade },
    );

    expect(cheap.calls).toHaveLength(1);
    expect(expensive.calls).toHaveLength(0);
    expect(mid.calls).toHaveLength(0);
  });

  it("lineart_render includes seedream, excludes ideogram", async () => {
    const seedream = countingAdapter("seedream", seedreamSupports);
    const ideogram = countingAdapter("ideogram", ideogramSupports);
    await orchestrate(
      { instruction: "test", inputType: "lineart_render", mode: "quality", resolution: "draft" },
      {},
      { adapters: [seedream, ideogram], grade: fakeGrade },
    );
    expect(seedream.calls.length).toBeGreaterThan(0);
    expect(ideogram.calls).toHaveLength(0);
  });

  it("explicit models list is intersected with supports() — unsupported model is skipped", async () => {
    const nano     = countingAdapter("nano", allTypes);
    const ideogram = countingAdapter("ideogram", ideogramSupports);

    // Asking for ideogram explicitly but passing a sourceImageUrl → ideogram not eligible
    await orchestrate(
      {
        instruction: "test",
        inputType: "text_to_image",
        mode: "quality",
        resolution: "draft",
        sourceImageUrl: "https://example.com/base.png",
        models: ["ideogram", "nano"],
      },
      {},
      { adapters: [nano, ideogram], grade: fakeGrade },
    );

    expect(nano.calls.length).toBeGreaterThan(0);
    expect(ideogram.calls).toHaveLength(0);
  });
});
