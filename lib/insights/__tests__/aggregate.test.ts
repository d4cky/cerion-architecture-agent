import { describe, it, expect } from "vitest";
import { aggregateInsights, type InsightsRow } from "@/lib/insights/aggregate";

const NOW = Date.parse("2026-06-17T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();

function row(p: Partial<InsightsRow>): InsightsRow {
  return {
    model_used: "fal-ai/nano-banana-pro/edit",
    qc_score: 0.9,
    cost_usd: 0.15,
    created_at: daysAgo(1),
    resolution: "draft",
    project_id: "p1",
    project_title: "Project 1",
    ...p,
  };
}

describe("aggregateInsights", () => {
  it("returns empty totals for no rows", () => {
    const r = aggregateInsights([], null, NOW);
    expect(r.totals.renders).toBe(0);
    expect(r.totals.avgQc).toBeNull();
    expect(r.totals.passRate).toBeNull();
    expect(r.totals.avgCostPerRender).toBe(0);
    expect(r.previous).toBeNull();
  });

  it("ignores rows without a model_used", () => {
    const r = aggregateInsights([row({ model_used: null }), row({})], null, NOW);
    expect(r.totals.renders).toBe(1);
  });

  it("computes totals, avg QC, pass rate and avg cost/render", () => {
    const rows = [
      row({ qc_score: 0.9, cost_usd: 0.15 }),
      row({ qc_score: 0.6, cost_usd: 0.05 }), // below pass threshold
      row({ qc_score: null, cost_usd: 0.1 }), // unscored: counts for cost, not QC
    ];
    const r = aggregateInsights(rows, null, NOW);
    expect(r.totals.renders).toBe(3);
    expect(r.totals.totalCost).toBeCloseTo(0.3, 5);
    expect(r.totals.avgQc).toBeCloseTo(0.75, 5); // (0.9+0.6)/2
    expect(r.totals.passRate).toBeCloseTo(0.5, 5); // 1 of 2 scored passes
    expect(r.totals.avgCostPerRender).toBeCloseTo(0.1, 5);
  });

  it("buckets QC scores around the 70% pass line", () => {
    const rows = [
      row({ qc_score: 0.4 }),
      row({ qc_score: 0.65 }),
      row({ qc_score: 0.8 }),
      row({ qc_score: 0.95 }),
    ];
    const counts = aggregateInsights(rows, null, NOW).qcBuckets.map((b) => b.count);
    expect(counts).toEqual([1, 1, 1, 1]);
  });

  it("splits draft vs final resolutions", () => {
    const r = aggregateInsights([row({ resolution: "draft" }), row({ resolution: "final" }), row({ resolution: "final" })], null, NOW);
    expect(r.resolutions).toEqual({ draft: 1, final: 2 });
  });

  it("aggregates per model and per project, sorted", () => {
    const rows = [
      row({ model_used: "fal-ai/bytedance/seedream/v4.5/edit", project_id: "p2", project_title: "Two", cost_usd: 0.03 }),
      row({ model_used: "fal-ai/nano-banana-pro/edit", project_id: "p1", project_title: "One", cost_usd: 0.15 }),
      row({ model_used: "fal-ai/nano-banana-pro/edit", project_id: "p1", project_title: "One", cost_usd: 0.15 }),
    ];
    const r = aggregateInsights(rows, null, NOW);
    expect(r.models[0].renders).toBe(2); // nano most used first
    expect(r.models[0].label).toContain("Nano");
    expect(r.perProject[0].projectId).toBe("p1"); // highest cost first
    expect(r.perProject[0].totalCost).toBeCloseTo(0.3, 5);
  });

  it("computes period-over-period previous window when ranged", () => {
    const rows = [
      row({ created_at: daysAgo(2), cost_usd: 0.15 }), // current (within 7d)
      row({ created_at: daysAgo(3), cost_usd: 0.15 }), // current
      row({ created_at: daysAgo(10), cost_usd: 0.05 }), // previous (7-14d)
    ];
    const r = aggregateInsights(rows, 7, NOW);
    expect(r.totals.renders).toBe(2);
    expect(r.previous).toEqual({ renders: 1, totalCost: 0.05 });
  });

  it("does not compute previous when no range", () => {
    const r = aggregateInsights([row({})], null, NOW);
    expect(r.previous).toBeNull();
  });
});
