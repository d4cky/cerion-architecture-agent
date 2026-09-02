import { describe, it, expect } from "vitest";
import { defaultModelIdsFor, controlsFor, fallbackModelIdFor } from "../modelPicker";
import type { InputType } from "@/lib/engine/types";

const CANNY = "fal-ai/flux-control-lora-canny";
const DEPTH = "fal-ai/flux-control-lora-depth";
const FILL = "fal-ai/flux-lora-fill";
const NANO = "fal-ai/nano-banana-pro/edit";
const SEEDREAM = "fal-ai/bytedance/seedream/v4.5/edit";
const IDEOGRAM = "fal-ai/ideogram/v2";

const ALL_KINDS: InputType[] = ["photoreal_edit", "lineart_render", "massing_render", "text_to_image"];

describe("defaultModelIdsFor", () => {
  it("leads the sketch workflow with Structural Lines", () => {
    expect(defaultModelIdsFor("lineart_render", true)).toEqual([CANNY]);
  });

  it("leads the massing workflow with Structural Depth", () => {
    expect(defaultModelIdsFor("massing_render", true)).toEqual([DEPTH]);
  });

  it("skips the structural model when it has no source image to condition on", () => {
    expect(defaultModelIdsFor("lineart_render", false)).not.toContain(CANNY);
    expect(defaultModelIdsFor("massing_render", false)).not.toContain(DEPTH);
  });

  it("fans out across two proven models elsewhere", () => {
    expect(defaultModelIdsFor("photoreal_edit", true)).toEqual([NANO, SEEDREAM]);
    expect(defaultModelIdsFor("text_to_image", false)).toEqual([NANO, IDEOGRAM]);
  });

  it("never defaults to the mask-only fill model", () => {
    for (const kind of ALL_KINDS) {
      expect(defaultModelIdsFor(kind, true), kind).not.toContain(FILL);
      expect(defaultModelIdsFor(kind, false), kind).not.toContain(FILL);
    }
  });

  it("always returns at least one model", () => {
    for (const kind of ALL_KINDS) {
      expect(defaultModelIdsFor(kind, true).length, kind).toBeGreaterThan(0);
      expect(defaultModelIdsFor(kind, false).length, kind).toBeGreaterThan(0);
    }
  });
});

describe("controlsFor", () => {
  it("offers the aspect-ratio picker for Nano and Ideogram", () => {
    expect(controlsFor([NANO])).toContain("aspectRatio");
    expect(controlsFor([IDEOGRAM])).toContain("aspectRatio");
  });

  it("offers the output-size picker for Seedream", () => {
    expect(controlsFor([SEEDREAM])).toContain("seedreamSize");
    expect(controlsFor([SEEDREAM])).not.toContain("aspectRatio");
  });

  it("offers no secondary picker for the structural models", () => {
    expect(controlsFor([CANNY])).toEqual([]);
    expect(controlsFor([DEPTH])).toEqual([]);
  });

  it("offers nothing while comparing, since the controls would disagree", () => {
    expect(controlsFor([NANO, SEEDREAM])).toEqual([]);
  });

  it("offers nothing for an unknown id", () => {
    expect(controlsFor(["fal-ai/not-a-model"])).toEqual([]);
  });
});

// The fallback fires when nothing the user picked is available in the current workflow.
// Cheapest-capable reproduces the previous hand-written preference exactly, and makes the
// rule explicit: an involuntary substitution should never cost more than it has to.
describe("fallbackModelIdFor", () => {
  it("prefers the cheapest model that can do the job", () => {
    expect(fallbackModelIdFor("photoreal_edit", true)).toBe(SEEDREAM);
    expect(fallbackModelIdFor("lineart_render", true)).toBe(SEEDREAM);
    expect(fallbackModelIdFor("massing_render", true)).toBe(SEEDREAM);
    expect(fallbackModelIdFor("text_to_image", true)).toBe(SEEDREAM);
  });

  it("uses Ideogram for a fresh concept, where Seedream cannot run", () => {
    expect(fallbackModelIdFor("text_to_image", false)).toBe(IDEOGRAM);
  });

  it("never falls back to the mask-only fill model", () => {
    for (const kind of ALL_KINDS) {
      expect(fallbackModelIdFor(kind, true), kind).not.toBe(FILL);
      expect(fallbackModelIdFor(kind, false), kind).not.toBe(FILL);
    }
  });
});
