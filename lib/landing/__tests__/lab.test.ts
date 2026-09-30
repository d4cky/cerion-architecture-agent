import { describe, it, expect } from "vitest";
import { alongLoop, runsPerDay } from "@/lib/landing/lab";

describe("runsPerDay", () => {
  it("divides the budget by what one run costs, in cents", () => {
    expect(runsPerDay(0.5, 0.15, 1)).toBe(3);
    expect(runsPerDay(0.5, 0.15, 2)).toBe(1);
    expect(runsPerDay(5, 0.03, 3)).toBe(55);
    expect(runsPerDay(0.3, 0.15, 2)).toBe(1); // exactly on the cap counts
  });

  it("has no answer for an uncapped plan or a free model", () => {
    expect(runsPerDay(null, 0.15, 1)).toBeNull();
    expect(runsPerDay(5, 0, 1)).toBeNull();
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
