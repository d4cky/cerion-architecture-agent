import { describe, expect, it } from "vitest";
import { defaultRecipe, isIdentityRecipe, parseRecipe } from "../recipe";

describe("isIdentityRecipe", () => {
  it("is true for a fresh default recipe", () => {
    expect(isIdentityRecipe(defaultRecipe())).toBe(true);
  });

  it("is false once any adjustment changes", () => {
    const r = defaultRecipe();
    r.adjustments.exposure = 10;
    expect(isIdentityRecipe(r)).toBe(false);
  });

  it("is false once a curve point is added", () => {
    const r = defaultRecipe();
    r.curves.rgb = [{ x: 0, y: 0 }, { x: 0.5, y: 0.6 }, { x: 1, y: 1 }];
    expect(isIdentityRecipe(r)).toBe(false);
  });

  it("is false when a mask is present", () => {
    const r = defaultRecipe();
    r.mask = { dataUrl: "x", width: 1, height: 1, invert: false, feather: 0 };
    expect(isIdentityRecipe(r)).toBe(false);
  });
});

describe("parseRecipe", () => {
  it("fills missing fields from defaults", () => {
    const r = parseRecipe({ adjustments: { exposure: 5 } });
    expect(r.adjustments.exposure).toBe(5);
    expect(r.adjustments.contrast).toBe(0);
    expect(r.curves.rgb).toHaveLength(2);
    expect(r.mask).toBeNull();
  });

  it("returns defaults for garbage input", () => {
    expect(isIdentityRecipe(parseRecipe(null))).toBe(true);
    expect(isIdentityRecipe(parseRecipe("nope"))).toBe(true);
  });
});
