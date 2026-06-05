import { describe, it, expect } from "vitest";
import { aggregateCost } from "../spend";

describe("aggregateCost", () => {
  it("sums positive costs", () => {
    expect(aggregateCost([{ cost_usd: 0.15 }, { cost_usd: 0.03 }])).toBeCloseTo(0.18);
  });

  it("returns 0 for empty array", () => {
    expect(aggregateCost([])).toBe(0);
  });

  it("handles null cost_usd as 0", () => {
    expect(aggregateCost([{ cost_usd: null }, { cost_usd: 0.1 }])).toBeCloseTo(0.1);
  });

  it("handles undefined cost_usd as 0", () => {
    expect(aggregateCost([{}, { cost_usd: 0.05 }])).toBeCloseTo(0.05);
  });

  it("handles string-coercible numbers (DB may return strings)", () => {
    expect(aggregateCost([{ cost_usd: "0.15" as unknown as number }])).toBeCloseTo(0.15);
  });

  it("accumulates many rows correctly", () => {
    const rows = Array.from({ length: 10 }, () => ({ cost_usd: 0.03 }));
    expect(aggregateCost(rows)).toBeCloseTo(0.30);
  });
});
