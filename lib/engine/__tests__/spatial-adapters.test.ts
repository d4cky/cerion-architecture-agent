import { describe, it, expect } from "vitest";
import { structuralLines as fluxControlCanny, structuralDepth as fluxControlDepth } from "../adapters";
import { requestFor } from "../providers/catalog";
import { orchestrate } from "../orchestrator";
import type { GenerationInput, ModelResult, QcVerdict } from "../types";
import type { ModelAdapter } from "../adapters";

const CANNY = "structural-lines";
const DEPTH = "structural-depth";
const FILL = "surgical-fill";

const buildModelInput = (key: string, input: GenerationInput, styleUrl?: string) => requestFor(key, input, { styleUrl }).input;

const baseInput = (over: Partial<GenerationInput> = {}): GenerationInput => ({
  instruction: "warm oak interior, 3000K lighting",
  inputType: "lineart_render",
  mode: "cost",
  resolution: "draft",
  sourceImageUrl: "https://example.com/drawing.png",
  ...over,
});

describe("structural model mode gating", () => {
  it("Structural Lines (canny) is bound to the sketch workflow only", () => {
    expect(fluxControlCanny.supports("lineart_render", true)).toBe(true);
    expect(fluxControlCanny.supports("lineart_render", false)).toBe(false); // needs a source
    expect(fluxControlCanny.supports("massing_render", true)).toBe(false);
    expect(fluxControlCanny.supports("photoreal_edit", true)).toBe(false);
  });

  it("Structural Depth is bound to the massing workflow only — never generic photoreal edits", () => {
    expect(fluxControlDepth.supports("massing_render", true)).toBe(true);
    expect(fluxControlDepth.supports("massing_render", false)).toBe(false);
    expect(fluxControlDepth.supports("photoreal_edit", true)).toBe(false);
    expect(fluxControlDepth.supports("lineart_render", true)).toBe(false);
  });
});

describe("buildModelInput — flux-control-lora", () => {
  it("canny uses control_lora_image_url + strong pin, never image_urls", () => {
    const out = buildModelInput(CANNY, baseInput({ aspectRatio: "16:9" }));
    expect(out.control_lora_image_url).toBe("https://example.com/drawing.png");
    expect(out.control_lora_strength).toBe(0.85);
    expect(out.num_inference_steps).toBe(28);
    expect(out.image_size).toBe("landscape_16_9");
    expect(out.prompt).toBe("warm oak interior, 3000K lighting");
    expect(out.image_urls).toBeUndefined();
  });

  it("depth pins a little looser than canny", () => {
    const out = buildModelInput(DEPTH, baseInput({ inputType: "photoreal_edit" }));
    expect(out.control_lora_strength).toBe(0.7);
  });

  it("omits image_size when no aspect ratio is set", () => {
    expect(buildModelInput(CANNY, baseInput()).image_size).toBeUndefined();
  });
});

describe("house style reaches only the models that take one", () => {
  it("structural and fill models merge the resolved style weights", () => {
    expect(buildModelInput(CANNY, baseInput(), "https://cdn.example.com/style.safetensors").loras).toEqual([
      { path: "https://cdn.example.com/style.safetensors", scale: 1 },
    ]);
    expect(buildModelInput(FILL, baseInput({ maskImageUrl: "m" }), "s").loras).toEqual([{ path: "s", scale: 1 }]);
    expect(buildModelInput(CANNY, baseInput()).loras).toBeUndefined();
  });
});

describe("buildModelInput — flux-lora-fill (surgical delta)", () => {
  it("maps source→image_url, mask→mask_url, and pastes back the unmasked region", () => {
    const out = buildModelInput(
      FILL,
      baseInput({ inputType: "photoreal_edit", maskImageUrl: "https://example.com/mask.png" }),
    );
    expect(out.image_url).toBe("https://example.com/drawing.png");
    expect(out.mask_url).toBe("https://example.com/mask.png");
    expect(out.paste_back).toBe(true);
    expect(out.image_urls).toBeUndefined();
  });

  it("forwards a seed only when provided", () => {
    expect(buildModelInput(FILL, baseInput({ maskImageUrl: "m" })).seed).toBeUndefined();
    expect(buildModelInput(FILL, baseInput({ maskImageUrl: "m", seed: 42 })).seed).toBe(42);
  });
});

// ---- selection logic, exercised through orchestrate with counting fakes ----

const pass: QcVerdict = { score: 0.9, pass: true, reasons: [] };
const fakeGrade = async (): Promise<QcVerdict> => pass;

function countingAdapter(
  id: string,
  supports: (t: string, hasSource?: boolean) => boolean,
  cost: number,
): ModelAdapter & { calls: string[] } {
  const calls: string[] = [];
  return {
    id,
    calls,
    supports,
    estimateCredits: () => cost,
    generate: async (): Promise<ModelResult> => {
      calls.push(id);
      return { modelId: id, imageUrl: "https://example.com/img.png", latencyMs: 10, costUsd: cost };
    },
  };
}

const all = () => true;
const seedreamSupports = (t: string, s?: boolean) => t !== "text_to_image" || !!s;

function fleet() {
  return {
    canny: countingAdapter(CANNY, (t, s) => t === "lineart_render" && !!s, 0.05),
    depth: countingAdapter(DEPTH, (t, s) => t === "photoreal_edit" && !!s, 0.05),
    nano: countingAdapter("nano-banana-pro", all, 0.1),
    seedream: countingAdapter("seedream-4.5", seedreamSupports, 0.03),
  };
}

describe("selectAdapters — spatial conditioning", () => {
  it("cost mode never auto-selects a control model — the cheapest proven model wins", async () => {
    const f = fleet();
    await orchestrate(
      { ...baseInput({ inputType: "photoreal_edit", geometryLock: true }) },
      {},
      { adapters: [f.canny, f.depth, f.nano, f.seedream], grade: fakeGrade },
    );
    expect(f.seedream.calls).toHaveLength(1); // cheapest proven at 0.03
    expect(f.depth.calls).toHaveLength(0);
    expect(f.canny.calls).toHaveLength(0);
  });

  it("control models are opt-in: an explicit model pick is honoured", async () => {
    const f = fleet();
    await orchestrate(
      { ...baseInput({ inputType: "photoreal_edit", geometryLock: true, models: [DEPTH] }) },
      {},
      { adapters: [f.canny, f.depth, f.nano, f.seedream], grade: fakeGrade },
    );
    expect(f.depth.calls).toHaveLength(1);
    expect(f.seedream.calls).toHaveLength(0);
  });

  it("quality mode fans out across the strong models, excluding control models", async () => {
    const f = fleet();
    await orchestrate(
      { ...baseInput({ inputType: "photoreal_edit", mode: "quality", geometryLock: true }) },
      {},
      { adapters: [f.depth, f.nano, f.seedream], grade: fakeGrade },
    );
    // Best-of-N over the proven models; the control model stays opt-in (explicit pick only).
    expect(f.nano.calls.length).toBeGreaterThan(0);
    expect(f.seedream.calls.length).toBeGreaterThan(0);
    expect(f.depth.calls).toHaveLength(0);
  });

  it("control models can still be pinned into a quality fan-out explicitly", async () => {
    const f = fleet();
    await orchestrate(
      { ...baseInput({ inputType: "photoreal_edit", mode: "quality", geometryLock: true, models: [DEPTH, "nano-banana-pro"] }) },
      {},
      { adapters: [f.depth, f.nano, f.seedream], grade: fakeGrade },
    );
    expect(f.depth.calls.length).toBeGreaterThan(0);
    expect(f.nano.calls.length).toBeGreaterThan(0);
  });

  it("a mask routes exclusively to the fill model, overriding mode and fan-out", async () => {
    const f = fleet();
    // fill is excluded from generic selection (supports === false), only the mask guard picks it.
    const fill = countingAdapter(FILL, () => false, 0.05);
    await orchestrate(
      {
        ...baseInput({
          inputType: "photoreal_edit",
          mode: "quality",
          maskImageUrl: "https://example.com/mask.png",
        }),
      },
      {},
      { adapters: [f.depth, f.nano, f.seedream, fill], grade: fakeGrade },
    );
    expect(fill.calls).toHaveLength(1);
    expect(f.depth.calls).toHaveLength(0);
    expect(f.nano.calls).toHaveLength(0);
    expect(f.seedream.calls).toHaveLength(0);
  });
});
