import { describe, it, expect } from "vitest";
import { aggregateUsage, type UsageRow } from "../aggregate";

const NOW = new Date("2026-06-21T12:00:00Z");

function row(daysAgo: number, cost: number, model: string, resolution = "draft"): UsageRow {
  return {
    model_used: model,
    cost_usd: cost,
    created_at: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString(),
    resolution,
  };
}

describe("aggregateUsage", () => {
  it("rolls up totals, month and 30-day windows", () => {
    const rows = [
      row(0, 0.04, "fal-ai/nano-banana-pro"),
      row(2, 0.06, "fal-ai/bytedance/seedream/v4.5/edit"),
      row(40, 0.12, "fal-ai/nano-banana-pro", "final"), // outside 30d, outside June
    ];
    const u = aggregateUsage(rows, NOW);
    expect(u.totalRenders).toBe(3);
    expect(u.totalCostUsd).toBeCloseTo(0.22, 5);
    expect(u.last30Renders).toBe(2);
    expect(u.last30CostUsd).toBeCloseTo(0.1, 5);
    expect(u.monthRenders).toBe(2); // the 40-days-ago row is in May
    expect(u.finalRenders).toBe(1);
    expect(u.draftRenders).toBe(2);
  });

  it("orders model breakdown by cost desc", () => {
    const u = aggregateUsage(
      [row(1, 0.02, "cheap"), row(1, 0.5, "pricey"), row(1, 0.01, "cheap")],
      NOW,
    );
    expect(u.models[0].model).toBe("pricey");
    expect(u.models[1].model).toBe("cheap");
    expect(u.models[1].renders).toBe(2);
  });

  it("gap-fills exactly 30 daily points", () => {
    const u = aggregateUsage([row(0, 0.04, "m")], NOW);
    expect(u.daily).toHaveLength(30);
    expect(u.daily.at(-1)?.renders).toBe(1); // today
    expect(u.daily[0].renders).toBe(0); // 29 days ago, empty
  });

  it("handles empty input", () => {
    const u = aggregateUsage([], NOW);
    expect(u.totalRenders).toBe(0);
    expect(u.totalCostUsd).toBe(0);
    expect(u.models).toEqual([]);
    expect(u.daily).toHaveLength(30);
  });
});
