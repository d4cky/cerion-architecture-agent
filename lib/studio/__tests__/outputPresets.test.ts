import { describe, it, expect } from "vitest";
import { OUTPUT_PRESETS, matchOutputPreset } from "../outputPresets";

describe("output presets", () => {
  it("each preset carries a valid aspect ratio + seedream size", () => {
    for (const p of OUTPUT_PRESETS) {
      expect(p.aspectRatio).toBeTruthy();
      expect(p.seedreamSize).toBeTruthy();
      expect(p.label).toBeTruthy();
    }
  });

  it("matches a preset when both ratio and size line up", () => {
    expect(matchOutputPreset("16:9", "landscape_16_9")).toBe("hero");
    expect(matchOutputPreset("3:4", "portrait_4_3")).toBe("board");
    expect(matchOutputPreset("1:1", "square_hd")).toBe("square");
  });

  it("falls back to matching either field (model picked only one)", () => {
    expect(matchOutputPreset("16:9", "auto_2K")).toBe("hero");
    expect(matchOutputPreset("auto", "square_hd")).toBe("square");
  });

  it("returns null when nothing matches", () => {
    expect(matchOutputPreset("auto", "auto_2K")).toBeNull();
  });
});
