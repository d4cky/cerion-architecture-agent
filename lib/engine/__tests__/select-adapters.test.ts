import { describe, it, expect } from "vitest";
import { orchestrate } from "../orchestrator";
import type { GenerationInput, ModelResult, QcVerdict } from "../types";
import type { ModelAdapter } from "../adapters";

const pass: QcVerdict = { score: 0.9, pass: true, reasons: [] };
const fakeGrade = async (): Promise<QcVerdict> => pass;

function countingAdapter(id: string, supportsType: (t: string) => boolean, cost = 0.1): ModelAdapter & { calls: string[] } {
  const calls: string[] = [];
  return {
    id,
    calls,
    supports: (t) => supportsType(t),
    estimateCostUsd: () => cost,
    generate: async (input: GenerationInput): Promise<ModelResult> => {
      calls.push(id);
      return { modelId: id, imageUrl: "https://example.com/img.png", latencyMs: 50, costUsd: cost };
    },
  };
}

const allTypes = () => true;
const notTextInImage = (t: string) => t !== "text_in_image";
const textAndPhotoreal = (t: string) => t === "text_in_image" || t === "photoreal_edit";

describe("selectAdapters eligibility", () => {
  it("text_in_image excludes adapters that don't support it (seedream)", async () => {
    const nano = countingAdapter("nano", allTypes);
    const gpt = countingAdapter("gpt", textAndPhotoreal);
    const seedream = countingAdapter("seedream", notTextInImage);

    await orchestrate(
      { instruction: "add text", inputType: "text_in_image", mode: "quality", resolution: "draft" },
      {},
      { adapters: [nano, gpt, seedream], grade: fakeGrade },
    );

    expect(nano.calls.length).toBeGreaterThan(0);
    expect(gpt.calls.length).toBeGreaterThan(0);
    expect(seedream.calls).toHaveLength(0);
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
    const mid = countingAdapter("mid", allTypes, 0.2);
    const cheap = countingAdapter("cheap", allTypes, 0.01);

    await orchestrate(
      { instruction: "test", inputType: "photoreal_edit", mode: "cost", resolution: "draft" },
      {},
      { adapters: [expensive, mid, cheap], grade: fakeGrade },
    );

    expect(cheap.calls).toHaveLength(1);
    expect(expensive.calls).toHaveLength(0);
    expect(mid.calls).toHaveLength(0);
  });

  it("lineart_render includes seedream", async () => {
    const seedream = countingAdapter("seedream", notTextInImage);
    await orchestrate(
      { instruction: "test", inputType: "lineart_render", mode: "quality", resolution: "draft" },
      {},
      { adapters: [seedream], grade: fakeGrade },
    );
    expect(seedream.calls.length).toBeGreaterThan(0);
  });
});
