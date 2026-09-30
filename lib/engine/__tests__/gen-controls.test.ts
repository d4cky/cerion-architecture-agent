import { describe, it, expect, vi } from "vitest";
import { orchestrate } from "../orchestrator";
import { ALL_ADAPTERS, withModelTimeout } from "../adapters";
import { requestFor } from "../providers/catalog";
import type { GenerationInput, ModelResult, QcVerdict } from "../types";

// The provider payload and endpoint the gateway would send for a model key.
const buildModelInput = (key: string, input: GenerationInput) => requestFor(key, input).input;
const resolveRuntimeModelId = (key: string, input: GenerationInput) => requestFor(key, input).endpoint;

const pass: QcVerdict = { score: 0.9, pass: true, reasons: [] };
const fakeGrade = async (): Promise<QcVerdict> => pass;

const [nanoId, seedreamId, ideogramId] = ALL_ADAPTERS.map((a) => a.id);

// ── buildModelInput ────────────────────────────────────────────────────────────

describe("buildModelInput — base payload", () => {
  it("always includes prompt and num_images:1", () => {
    const p = buildModelInput(nanoId, {
      instruction: "warm marble",
      inputType: "photoreal_edit",
      mode: "cost",
      resolution: "draft",
    });
    expect(p.prompt).toBe("warm marble");
    expect(p.num_images).toBe(1);
  });

  it("includes image_urls array when sourceImageUrl is set", () => {
    const p = buildModelInput(nanoId, {
      instruction: "x",
      inputType: "photoreal_edit",
      mode: "cost",
      resolution: "draft",
      sourceImageUrl: "https://example.com/src.png",
    });
    expect(p.image_urls).toEqual(["https://example.com/src.png"]);
  });

  it("includes source image followed by reference images", () => {
    const p = buildModelInput(nanoId, {
      instruction: "x",
      inputType: "photoreal_edit",
      mode: "cost",
      resolution: "draft",
      sourceImageUrl: "https://example.com/src.png",
      referenceImageUrls: ["https://example.com/ref-a.png", "https://example.com/ref-b.png"],
    });
    expect(p.image_urls).toEqual([
      "https://example.com/src.png",
      "https://example.com/ref-a.png",
      "https://example.com/ref-b.png",
    ]);
  });

  it("omits image_urls when sourceImageUrl is absent", () => {
    const p = buildModelInput(nanoId, {
      instruction: "x",
      inputType: "photoreal_edit",
      mode: "cost",
      resolution: "draft",
    });
    expect(p.image_urls).toBeUndefined();
  });
});

describe("buildModelInput — aspect ratio params", () => {
  it("Nano Banana Pro emits aspect_ratio", () => {
    const p = buildModelInput(nanoId, {
      instruction: "x",
      inputType: "photoreal_edit",
      mode: "cost",
      resolution: "draft",
      aspectRatio: "16:9",
    });
    expect(p.aspect_ratio).toBe("16:9");
    expect(p.image_size).toBeUndefined();
  });

  it("Nano Banana Pro emits fal resolution and png output", () => {
    const draft = buildModelInput(nanoId, {
      instruction: "x",
      inputType: "photoreal_edit",
      mode: "cost",
      resolution: "draft",
      sourceImageUrl: "https://example.com/src.png",
    });
    const final = buildModelInput(nanoId, {
      instruction: "x",
      inputType: "photoreal_edit",
      mode: "cost",
      resolution: "final",
      sourceImageUrl: "https://example.com/src.png",
    });

    expect(draft.resolution).toBe("1K");
    expect(final.resolution).toBe("4K");
    expect(draft.output_format).toBe("png");
    expect(final.output_format).toBe("png");
  });

  it("Seedream emits image_size as named preset", () => {
    const p = buildModelInput(seedreamId, {
      instruction: "x",
      inputType: "photoreal_edit",
      mode: "cost",
      resolution: "draft",
      aspectRatio: "4:3",
    });
    expect(p.image_size).toBe("landscape_4_3");
    expect(p.aspect_ratio).toBeUndefined();
  });

  it("omits ratio params when aspectRatio is not set", () => {
    const pNano = buildModelInput(nanoId, {
      instruction: "x",
      inputType: "photoreal_edit",
      mode: "cost",
      resolution: "draft",
    });
    expect(pNano.aspect_ratio).toBeUndefined();

    const pSeed = buildModelInput(seedreamId, {
      instruction: "x",
      inputType: "photoreal_edit",
      mode: "cost",
      resolution: "draft",
    });
    expect(pSeed.image_size).toBeUndefined();
  });

  it("Nano passes all aspect ratios through verbatim", () => {
    const ratios = ["1:1", "16:9", "4:3", "3:2", "9:16"] as const;
    for (const r of ratios) {
      const p = buildModelInput(nanoId, {
        instruction: "x",
        inputType: "photoreal_edit",
        mode: "cost",
        resolution: "draft",
        aspectRatio: r,
      });
      expect(p.aspect_ratio).toBe(r);
    }
  });

  it("Seedream maps all aspect ratios to named presets", () => {
    const cases: Array<[import("../types").AspectRatio, string]> = [
      ["1:1",  "square_hd"],
      ["16:9", "landscape_16_9"],
      ["4:3",  "landscape_4_3"],
      ["3:2",  "landscape_4_3"],
      ["9:16", "portrait_16_9"],
    ];
    for (const [ratio, expected] of cases) {
      const p = buildModelInput(seedreamId, {
        instruction: "x",
        inputType: "photoreal_edit",
        mode: "cost",
        resolution: "draft",
        aspectRatio: ratio,
      });
      expect(p.image_size).toBe(expected);
    }
  });
});

describe("buildModelInput — Ideogram v2", () => {
  it("emits text-to-image schema without image_urls or num_images", () => {
    const p = buildModelInput(ideogramId, {
      instruction: "modern glass tower at dusk",
      inputType: "text_to_image",
      mode: "cost",
      resolution: "draft",
      aspectRatio: "16:9",
    });
    expect(p).toEqual({
      prompt: "modern glass tower at dusk",
      aspect_ratio: "16:9",
      style: "realistic",
      expand_prompt: false,
    });
    expect(p.image_urls).toBeUndefined();
    expect(p.num_images).toBeUndefined();
  });

  it("maps unsupported aspect ratios to closest Ideogram preset", () => {
    const p = buildModelInput(ideogramId, {
      instruction: "x",
      inputType: "text_to_image",
      mode: "cost",
      resolution: "draft",
      aspectRatio: "21:9",
    });
    expect(p.aspect_ratio).toBe("16:10");
  });
});

describe("resolveRuntimeModelId — endpoint variants", () => {
  it("uses Nano edit endpoint when a source image exists", () => {
    const runtimeId = resolveRuntimeModelId(nanoId, {
      instruction: "edit the kitchen",
      inputType: "photoreal_edit",
      mode: "cost",
      resolution: "draft",
      sourceImageUrl: "https://example.com/source.png",
    });

    expect(runtimeId).toBe("fal-ai/nano-banana-pro/edit");
  });

  it("uses Nano text-to-image endpoint when no source image exists", () => {
    const runtimeId = resolveRuntimeModelId(nanoId, {
      instruction: "create a kitchen",
      inputType: "photoreal_edit",
      mode: "cost",
      resolution: "draft",
    });

    expect(runtimeId).toBe("fal-ai/nano-banana-pro");
  });

  it("keeps Seedream on one endpoint whatever the input", () => {
    const base = { instruction: "create a kitchen", inputType: "photoreal_edit" as const, mode: "cost" as const, resolution: "draft" as const };
    expect(resolveRuntimeModelId(seedreamId, base)).toBe(resolveRuntimeModelId(seedreamId, { ...base, sourceImageUrl: "s" }));
  });
});

describe("withModelTimeout", () => {
  it("rejects when a model stays pending past the limit", async () => {
    vi.useFakeTimers();
    try {
      const pending = new Promise<string>(() => undefined);
      const timed = withModelTimeout(pending, "nano-banana-pro", 1000);

      vi.advanceTimersByTime(1000);

      await expect(timed).rejects.toThrow("nano-banana-pro: timed out after 1s");
    } finally {
      vi.useRealTimers();
    }
  });
});

// ── orchestrate — explicit models override ─────────────────────────────────────

describe("orchestrate — explicit models selection", () => {
  it("uses only the pinned model, ignoring mode", async () => {
    const called: string[] = [];
    const makeAdapter = (id: string) => ({
      id,
      supports: () => true,
      estimateCostUsd: () => 0.1,
      generate: async (): Promise<ModelResult> => {
        called.push(id);
        return { modelId: id, imageUrl: "https://example.com/img.png", latencyMs: 50, costUsd: 0.1 };
      },
    });

    await orchestrate(
      {
        instruction: "test",
        inputType: "photoreal_edit",
        mode: "quality", // quality would normally use all adapters
        resolution: "draft",
        models: ["nano"],
      },
      {},
      {
        adapters: [makeAdapter("nano"), makeAdapter("seedream")],
        grade: fakeGrade,
      },
    );

    expect(called).toEqual(["nano"]);
  });

  it("can pin multiple models", async () => {
    const called: string[] = [];
    const makeAdapter = (id: string) => ({
      id,
      supports: () => true,
      estimateCostUsd: () => 0.1,
      generate: async (): Promise<ModelResult> => {
        called.push(id);
        return { modelId: id, imageUrl: "https://example.com/img.png", latencyMs: 50, costUsd: 0.1 };
      },
    });

    await orchestrate(
      {
        instruction: "test",
        inputType: "photoreal_edit",
        mode: "cost", // cost would normally pick just 1
        resolution: "draft",
        models: ["a", "b"],
      },
      {},
      {
        adapters: [makeAdapter("a"), makeAdapter("b"), makeAdapter("c")],
        grade: fakeGrade,
      },
    );

    expect(called.sort()).toEqual(["a", "b"]);
  });

  it("falls back to first adapter if pinned IDs don't match any adapter", async () => {
    const called: string[] = [];
    const adapter = {
      id: "real",
      supports: () => true,
      estimateCostUsd: () => 0.1,
      generate: async (): Promise<ModelResult> => {
        called.push("real");
        return { modelId: "real", imageUrl: "https://example.com/img.png", latencyMs: 50, costUsd: 0.1 };
      },
    };

    await orchestrate(
      { instruction: "test", inputType: "photoreal_edit", mode: "cost", resolution: "draft", models: ["nonexistent"] },
      {},
      { adapters: [adapter], grade: fakeGrade },
    );

    expect(called).toEqual(["real"]);
  });

  it("falls back to mode selection when models is empty array", async () => {
    const called: string[] = [];
    const adapters = ["a", "b", "c"].map((id) => ({
      id,
      supports: () => true,
      estimateCostUsd: () => 0.1,
      generate: async (): Promise<ModelResult> => {
        called.push(id);
        return { modelId: id, imageUrl: "https://example.com/img.png", latencyMs: 50, costUsd: 0.1 };
      },
    }));

    await orchestrate(
      { instruction: "test", inputType: "photoreal_edit", mode: "cost", resolution: "draft", models: [] },
      {},
      { adapters, grade: fakeGrade },
    );

    // cost mode picks 1; empty models array means fall through to mode
    expect(called).toHaveLength(1);
  });
});

describe("orchestrate — mode-aware prompting", () => {
  it("prepends the lineart rendering preamble before model generation", async () => {
    let seenInstruction = "";
    const adapter = {
      id: "seedream",
      supports: () => true,
      estimateCostUsd: () => 0.1,
      generate: async (input: import("../types").GenerationInput): Promise<ModelResult> => {
        seenInstruction = input.instruction;
        return { modelId: "seedream", imageUrl: "https://example.com/img.png", latencyMs: 50, costUsd: 0.1 };
      },
    };

    await orchestrate(
      { instruction: "warm timber facade", inputType: "lineart_render", mode: "cost", resolution: "draft" },
      {},
      { adapters: [adapter], grade: fakeGrade },
    );

    expect(seenInstruction).toContain("Architectural lineart-to-render");
    expect(seenInstruction).toContain("User instruction: warm timber facade");
  });
});
