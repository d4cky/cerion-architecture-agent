import { describe, it, expect, beforeAll } from "vitest";
import { isMaskEmpty, maskCoverage, invertMask } from "../mask";

// node test env has no canvas ImageData; invertMask constructs `new ImageData(w,h)`,
// so provide a minimal shim. The read-only helpers just need a {data,width,height}.
class FakeImageData {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  constructor(w: number, h: number) {
    this.width = w;
    this.height = h;
    this.data = new Uint8ClampedArray(w * h * 4);
  }
}
beforeAll(() => {
  (globalThis as unknown as { ImageData: unknown }).ImageData = FakeImageData;
});

/** Build a mask ImageData-like object from per-pixel alpha values. */
function mask(w: number, h: number, alphas: number[]): ImageData {
  const data = new Uint8ClampedArray(w * h * 4);
  alphas.forEach((a, i) => { data[i * 4 + 3] = a; });
  return { data, width: w, height: h } as unknown as ImageData;
}

describe("isMaskEmpty", () => {
  it("is true when no pixel has alpha", () => {
    expect(isMaskEmpty(mask(2, 2, [0, 0, 0, 0]))).toBe(true);
  });
  it("is false when any pixel is painted", () => {
    expect(isMaskEmpty(mask(2, 2, [0, 0, 255, 0]))).toBe(false);
  });
});

describe("maskCoverage", () => {
  it("counts pixels above the alpha-8 threshold", () => {
    // alphas: 9 (on), 8 (off, not > 8), 0 (off), 255 (on) -> 2/4
    expect(maskCoverage(mask(2, 2, [9, 8, 0, 255]))).toBe(0.5);
  });
  it("is 0 for an empty mask and 1 for a full one", () => {
    expect(maskCoverage(mask(2, 2, [0, 0, 0, 0]))).toBe(0);
    expect(maskCoverage(mask(2, 2, [255, 255, 255, 255]))).toBe(1);
  });
  it("guards against a zero-area mask", () => {
    expect(maskCoverage(mask(0, 0, []))).toBe(0);
  });
});

describe("invertMask", () => {
  it("inverts alpha and fills RGB white", () => {
    const out = invertMask(mask(2, 1, [255, 0]));
    // pixel 0 was opaque -> now transparent; pixel 1 was transparent -> now opaque
    expect(out.data[3]).toBe(0);
    expect(out.data[7]).toBe(255);
    // RGB set to white on both
    expect([out.data[0], out.data[1], out.data[2]]).toEqual([255, 255, 255]);
    expect([out.data[4], out.data[5], out.data[6]]).toEqual([255, 255, 255]);
  });
});
