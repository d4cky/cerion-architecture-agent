import { describe, it, expect } from "vitest";
import { alongLoop, maskStats, runsFor } from "@/lib/landing/lab";

describe("runsFor", () => {
  it("divides a plan's credits by what one run takes", () => {
    expect(runsFor(600, 15, 1)).toBe(40);
    expect(runsFor(600, 15, 2)).toBe(20);
    expect(runsFor(500, 3, 3)).toBe(55);
    expect(runsFor(30, 15, 2)).toBe(1); // exactly on the grant counts
  });

  it("has no answer for an unlimited plan or a free model", () => {
    expect(runsFor(null, 15, 1)).toBeNull();
    expect(runsFor(600, 0, 1)).toBeNull();
  });
});

describe("alongLoop", () => {
  it("passes through every waypoint and wraps around", () => {
    const pts = [[0, 0], [1, 0], [1, 1]] as const;
    expect(alongLoop(pts, 0)).toEqual([0, 0]);
    expect(alongLoop(pts, 1 / 3)).toEqual([1, 0]);
    expect(alongLoop(pts, 1)).toEqual([0, 0]);
  });
});

describe("maskStats", () => {
  // Four pixels, RGBA: the region is the first two.
  const region = [255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 255];
  const paint = (...on: number[]) => [0, 1, 2, 3].flatMap((i) => [255, 255, 255, on.includes(i) ? 255 : 0]);

  it("counts what the brush covers and what of it will change", () => {
    expect(maskStats(paint(0, 2), region)).toEqual({ painted: 0.5, changed: 0.25, onTarget: true });
  });

  it("finds nothing to change when the brush misses the region", () => {
    expect(maskStats(paint(2, 3), region)).toEqual({ painted: 0.5, changed: 0, onTarget: false });
  });

  it("handles an empty mask and a missing region", () => {
    expect(maskStats(paint(), region)).toEqual({ painted: 0, changed: 0, onTarget: false });
    expect(maskStats(paint(0), null)).toEqual({ painted: 0.25, changed: 0, onTarget: false });
    expect(maskStats([], region)).toEqual({ painted: 0, changed: 0, onTarget: false });
  });
});
