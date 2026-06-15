import { describe, it, expect } from "vitest";
import { buildModelInput } from "../adapters";
import { OUTPUT_PRESETS } from "@/lib/studio/outputPresets";
import type { GenerationInput } from "../types";

const NANO_EDIT = "fal-ai/nano-banana-pro/edit";
const NANO_TEXT = "fal-ai/nano-banana-pro";
const SEEDREAM = "fal-ai/bytedance/seedream/v4.5/edit";
const IDEOGRAM = "fal-ai/ideogram/v2";

const IDEOGRAM_EXPECT: Record<string, string> = { "16:9": "16:9", "3:4": "3:4", "1:1": "1:1" };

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
});
