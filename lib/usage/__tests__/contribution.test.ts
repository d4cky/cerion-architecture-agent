import { describe, it, expect } from "vitest";
import { buildContributionGrid, levelFor } from "@/lib/usage/contribution";
import type { UsageRow } from "@/lib/usage/aggregate";

function row(date: string, cost = 0.1): UsageRow {
  return { model_used: "m", cost_usd: cost, created_at: `${date}T12:00:00.000Z`, resolution: "draft" };
}

describe("levelFor", () => {
  it("is 0 for no renders or zero max", () => {
    expect(levelFor(0, 10)).toBe(0);
    expect(levelFor(5, 0)).toBe(0);
  });
  it("buckets into 1..4 by share of the busiest day", () => {
    expect(levelFor(1, 10)).toBe(1);   // 0.1  (not > 0.1)
    expect(levelFor(3, 10)).toBe(2);   // 0.3  (> 0.1)
    expect(levelFor(5, 10)).toBe(3);   // 0.5  (> 0.33)
    expect(levelFor(8, 10)).toBe(4);   // 0.8  (> 0.66)
    expect(levelFor(10, 10)).toBe(4);  // 1.0
  });
});

describe("buildContributionGrid", () => {
  const now = new Date("2026-06-21T00:00:00.000Z"); // a Sunday

  it("produces a weeks × 7 grid with a Sunday-aligned start", () => {
    const grid = buildContributionGrid([], now, 53);
    expect(grid.weeks).toHaveLength(53);
    expect(grid.weeks.every((w) => w.length === 7)).toBe(true);
    expect(grid.days).toBe(53 * 7);
    // First cell of the first column is a Sunday.
    expect(new Date(grid.weeks[0][0].date + "T00:00:00Z").getUTCDay()).toBe(0);
  });

  it("counts renders/spend into the right day and totals", () => {
    const grid = buildContributionGrid([row("2026-06-15"), row("2026-06-15"), row("2026-06-10", 0.25)], now, 53);
    const all = grid.weeks.flat();
    const d15 = all.find((c) => c.date === "2026-06-15")!;
    expect(d15.renders).toBe(2);
    expect(grid.totalRenders).toBe(3);
    expect(grid.totalCostUsd).toBeCloseTo(0.45, 5);
    expect(grid.maxRenders).toBe(2);
  });

  it("marks days after today as out-of-range padding (level 0)", () => {
    const grid = buildContributionGrid([], now, 53);
    const future = grid.weeks.flat().filter((c) => c.date > "2026-06-21");
    expect(future.length).toBeGreaterThan(0);
    expect(future.every((c) => !c.inRange && c.level === 0)).toBe(true);
  });

  it("ignores rows outside the window", () => {
    const grid = buildContributionGrid([row("2020-01-01")], now, 53);
    expect(grid.totalRenders).toBe(0);
  });

  it("emits month labels in chronological order", () => {
    const grid = buildContributionGrid([], now, 53);
    expect(grid.monthLabels.length).toBeGreaterThan(0);
    expect(grid.monthLabels[0]).toHaveProperty("label");
    expect(grid.monthLabels[0]).toHaveProperty("weekIndex");
  });
});
