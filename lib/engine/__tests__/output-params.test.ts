import { describe, it, expect } from "vitest";
import { buildModelInput } from "../adapters";
import { OUTPUT_PRESETS } from "@/lib/studio/outputPresets";
import type { GenerationInput } from "../types";

const NANO_EDIT = "fal-ai/nano-banana-pro/edit";
const NANO_TEXT = "fal-ai/nano-banana-pro";
const SEEDREAM = "fal-ai/bytedance/seedream/v4.5/edit";
const IDEOGRAM = "fal-ai/ideogram/v2";

const IDEOGRAM_EXPECT: Record<string, string> = {
  "16:9": "16:9", "3:4": "3:4", "1:1": "1:1", "9:16": "9:16", "21:9": "16:10", "4:3": "4:3",
};

function input(preset: (typeof OUTPUT_PRESETS)[number], withSource: boolean): GenerationInput {
  return {
    instruction: "x",
    inputType: withSource ? "photoreal_edit" : "text_to_image",
    mode: "cost",
    resolution: "draft",
    aspectRatio: preset.aspectRatio,
    seedreamSize: preset.seedreamSize,
    sourceImageUrl: withSource ? "https://example.com/s.png" : undefined,
  };
}

describe("output params reach each model correctly", () => {
  for (const preset of OUTPUT_PRESETS) {
    it(`Nano edit uses aspect_ratio for "${preset.label}"`, () => {
      const out = buildModelInput(NANO_EDIT, input(preset, true));
      expect(out.aspect_ratio).toBe(preset.aspectRatio);
      expect(out.resolution).toBe("1K"); // draft
    });

    it(`Nano text uses aspect_ratio for "${preset.label}"`, () => {
      const out = buildModelInput(NANO_TEXT, input(preset, false));
      expect(out.aspect_ratio).toBe(preset.aspectRatio);
    });

    it(`Seedream uses image_size for "${preset.label}"`, () => {
      const out = buildModelInput(SEEDREAM, input(preset, true));
      expect(out.image_size).toBe(preset.seedreamSize);
    });

    it(`Ideogram maps aspect ratio for "${preset.label}"`, () => {
      const out = buildModelInput(IDEOGRAM, input(preset, false));
      expect(out.aspect_ratio).toBe(IDEOGRAM_EXPECT[preset.aspectRatio]);
    });
  }

  it("final resolution upgrades Nano to 4K", () => {
    const out = buildModelInput(NANO_EDIT, { ...input(OUTPUT_PRESETS[0], true), resolution: "final" });
    expect(out.resolution).toBe("4K");
  });

  describe('"auto" aspect ratio', () => {
    const autoInput = (withSource: boolean): GenerationInput => ({
      instruction: "x",
      inputType: withSource ? "photoreal_edit" : "text_to_image",
      mode: "cost",
      resolution: "draft",
      aspectRatio: "auto",
      seedreamSize: "auto_2K",
      sourceImageUrl: withSource ? "https://example.com/s.png" : undefined,
    });

    it("Nano omits aspect_ratio for auto (no invalid 'auto' value sent)", () => {
      const out = buildModelInput(NANO_EDIT, autoInput(true));
      expect(out.aspect_ratio).toBeUndefined();
    });

    it("Seedream maps auto to a valid auto size", () => {
      expect(buildModelInput(SEEDREAM, autoInput(true)).image_size).toBe("auto_2K");
    });

    it("Ideogram maps auto to a valid ratio", () => {
      expect(buildModelInput(IDEOGRAM, autoInput(false)).aspect_ratio).toBe("1:1");
    });
  });
});
