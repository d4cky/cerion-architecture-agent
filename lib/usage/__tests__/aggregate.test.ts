import { describe, it, expect } from "vitest";
import { aggregateUsage, type UsageRow } from "../aggregate";

const NOW = new Date("2026-06-21T12:00:00Z");

function row(daysAgo: number, model: string, resolution = "draft"): UsageRow {
  return {
    model_used: model,
    created_at: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString(),
    resolution,
  };
}

describe("aggregateUsage", () => {
  it("rolls up totals, month and 30-day windows, in credits", () => {
    const rows = [
      row(0, "nano-banana-pro"), // 15
      row(2, "seedream-4.5"), // 3
      row(40, "nano-banana-pro", "final"), // outside 30d, outside June
      row(1, "surgical-fill"), // plan-included: 0
    ];
    const u = aggregateUsage(rows, NOW);
    expect(u.totalRenders).toBe(4);
    expect(u.totalCredits).toBe(33);
    expect(u.last30Renders).toBe(3);
    expect(u.last30Credits).toBe(18);
    expect(u.monthRenders).toBe(3); // the 40-days-ago row is in May
    expect(u.finalRenders).toBe(1);
    expect(u.draftRenders).toBe(3);
  });

  it("orders model breakdown by credits desc", () => {
    const u = aggregateUsage(
      [row(1, "seedream-4.5"), row(1, "nano-banana-pro"), row(1, "seedream-4.5")],
      NOW,
    );
    expect(u.models[0].model).toBe("nano-banana-pro");
    expect(u.models[1].model).toBe("seedream-4.5");
    expect(u.models[1].renders).toBe(2);
  });

  it("gap-fills exactly 30 daily points", () => {
    const u = aggregateUsage([row(0, "m")], NOW);
    expect(u.daily).toHaveLength(30);
    expect(u.daily.at(-1)?.renders).toBe(1); // today
    expect(u.daily[0].renders).toBe(0); // 29 days ago, empty
  });

  it("handles empty input", () => {
    const u = aggregateUsage([], NOW);
    expect(u.totalRenders).toBe(0);
    expect(u.totalCredits).toBe(0);
    expect(u.models).toEqual([]);
    expect(u.daily).toHaveLength(30);
  });
});
