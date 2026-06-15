import { describe, it, expect } from "vitest";
import { OUTPUT_PRESETS, activeOutputPresetId } from "../outputPresets";

describe("output presets", () => {
  it("each preset carries a valid aspect ratio + seedream size", () => {
    for (const p of OUTPUT_PRESETS) {
      expect(p.aspectRatio).toBeTruthy();
      expect(p.seedreamSize).toBeTruthy();
      expect(p.label).toBeTruthy();
    }
  });

  it("matches against aspect ratio for Nano/Ideogram (aspect-based models)", () => {
    expect(activeOutputPresetId(false, "16:9", "square_hd")).toBe("hero");
    expect(activeOutputPresetId(false, "3:4", "landscape_16_9")).toBe("board");
    expect(activeOutputPresetId(false, "1:1", "landscape_16_9")).toBe("square");
  });

  it("matches against seedream size for Seedream (size-based model)", () => {
    expect(activeOutputPresetId(true, "1:1", "landscape_16_9")).toBe("hero");
    expect(activeOutputPresetId(true, "16:9", "portrait_4_3")).toBe("board");
    expect(activeOutputPresetId(true, "16:9", "square_hd")).toBe("square");
  });

  it("returns null when the relevant field matches no preset", () => {
    // Seedream tuned to a non-preset size — no chip should light even if aspect matches one.
    expect(activeOutputPresetId(true, "16:9", "portrait_16_9")).toBeNull();
    // Nano tuned to a non-preset ratio.
    expect(activeOutputPresetId(false, "21:9", "landscape_16_9")).toBeNull();
  });
});
