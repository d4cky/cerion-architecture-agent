import { describe, expect, it } from "vitest";
import { composedLutBytes, curveToLut } from "../curve";

describe("curveToLut", () => {
  it("maps an identity curve to a near-linear ramp", () => {
    const lut = curveToLut([{ x: 0, y: 0 }, { x: 1, y: 1 }]);
    expect(lut[0]).toBeCloseTo(0, 5);
    expect(lut[255]).toBeCloseTo(1, 5);
    expect(lut[128]).toBeCloseTo(128 / 255, 2);
  });

  it("clamps outputs to 0..1 and respects endpoints", () => {
    const lut = curveToLut([{ x: 0, y: 0.2 }, { x: 1, y: 0.8 }]);
    expect(lut[0]).toBeCloseTo(0.2, 5);
    expect(lut[255]).toBeCloseTo(0.8, 5);
    for (const v of lut) expect(v).toBeGreaterThanOrEqual(0);
    for (const v of lut) expect(v).toBeLessThanOrEqual(1);
  });

  it("is monotonic for a monotonic control set (no overshoot)", () => {
    const lut = curveToLut([
      { x: 0, y: 0 },
      { x: 0.3, y: 0.1 },
      { x: 0.7, y: 0.9 },
      { x: 1, y: 1 },
    ]);
    for (let i = 1; i < lut.length; i++) {
      expect(lut[i]).toBeGreaterThanOrEqual(lut[i - 1] - 1e-6);
    }
  });
});

describe("composedLutBytes", () => {
  it("composes channel curve over the master curve", () => {
    const identity = curveToLut([{ x: 0, y: 0 }, { x: 1, y: 1 }]);
    const out = composedLutBytes(identity, identity);
    expect(out[0]).toBe(0);
    expect(out[255]).toBe(255);
  });
});
