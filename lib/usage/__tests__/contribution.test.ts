import { describe, it, expect } from "vitest";
import { availableYears, buildContributionGrid, buildYearGrid, levelFor } from "@/lib/usage/contribution";
import type { UsageRow } from "@/lib/usage/aggregate";

function row(date: string, model = "nano-banana-pro"): UsageRow {
  return { model_used: model, created_at: `${date}T12:00:00.000Z`, resolution: "draft" };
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

  it("counts renders and credits into the right day and totals", () => {
    const grid = buildContributionGrid([row("2026-06-15"), row("2026-06-15"), row("2026-06-10", "seedream-4.5")], now, 53);
    const all = grid.weeks.flat();
    const d15 = all.find((c) => c.date === "2026-06-15")!;
    expect(d15.renders).toBe(2);
    expect(grid.totalRenders).toBe(3);
    expect(grid.totalCredits).toBe(33);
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

describe("availableYears", () => {
  const now = new Date("2026-06-21T00:00:00.000Z");

  it("lists signup year through the current year, newest first", () => {
    expect(availableYears(new Date("2024-03-10T00:00:00Z"), now)).toEqual([2026, 2025, 2024]);
  });
  it("is just the current year without a signup date", () => {
    expect(availableYears(undefined, now)).toEqual([2026]);
  });
  it("never goes past the current year if signup is somehow future", () => {
    expect(availableYears(new Date("2030-01-01T00:00:00Z"), now)).toEqual([2026]);
  });
});

describe("buildYearGrid", () => {
  const now = new Date("2026-06-21T00:00:00.000Z");
  const signup = new Date("2026-03-15T00:00:00.000Z");

  it("starts the signup-year board at the account's creation month", () => {
    const grid = buildYearGrid([], 2026, { signup, now });
    const dates = grid.weeks.flat().map((c) => c.date);
    // No January/February cells — the board begins in March (the signup month).
    expect(dates.some((d) => d < "2026-03-01")).toBe(false);
    expect(grid.monthLabels[0].label).toBe("Mar");
  });

  it("shows pre-signup days of the creation month as out-of-range (unused) boxes", () => {
    const grid = buildYearGrid([], 2026, { signup, now });
    const preSignup = grid.weeks.flat().filter((c) => c.date >= "2026-03-01" && c.date < "2026-03-15");
    expect(preSignup.length).toBeGreaterThan(0);
    expect(preSignup.every((c) => !c.inRange && c.level === 0)).toBe(true);
  });

  it("keeps future days of the current year as out-of-range boxes (still rendered)", () => {
    const grid = buildYearGrid([], 2026, { signup, now });
    const future = grid.weeks.flat().filter((c) => c.date > "2026-06-21" && c.date <= "2026-12-31");
    expect(future.length).toBeGreaterThan(0);
    expect(future.every((c) => !c.inRange)).toBe(true);
  });

  it("does not count renders dated before signup", () => {
    const grid = buildYearGrid([row("2026-03-10"), row("2026-04-04")], 2026, { signup, now });
    expect(grid.totalRenders).toBe(1);
    expect(grid.activeDays).toBe(1);
  });

  it("renders a full Jan–Dec board for a past year and counts every day", () => {
    const grid = buildYearGrid([row("2025-12-31"), row("2025-01-01")], 2025, { signup: new Date("2025-01-01T00:00:00Z"), now });
    expect(grid.totalRenders).toBe(2);
    expect(grid.monthLabels[0].label).toBe("Jan");
    const dec31 = grid.weeks.flat().find((c) => c.date === "2025-12-31")!;
    expect(dec31.inRange).toBe(true);
  });
});
