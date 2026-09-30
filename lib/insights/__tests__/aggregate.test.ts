import { describe, it, expect } from "vitest";
import { aggregateInsights, type InsightsRow } from "@/lib/insights/aggregate";

const NOW = Date.parse("2026-06-17T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();

function row(p: Partial<InsightsRow>): InsightsRow {
  return {
    model_used: "nano-banana-pro",
    qc_score: 0.9,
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
    expect(r.totals.avgCreditsPerRender).toBe(0);
    expect(r.previous).toBeNull();
  });

  it("ignores rows without a model_used", () => {
    const r = aggregateInsights([row({ model_used: null }), row({})], null, NOW);
    expect(r.totals.renders).toBe(1);
  });

  it("computes totals, avg QC, pass rate and credits per render — in credits, never dollars", () => {
    const rows = [
      row({ qc_score: 0.9, model_used: "nano-banana-pro" }), // 15 credits
      row({ qc_score: 0.6, model_used: "seedream-4.5" }), // 3 credits; below pass threshold
      row({ qc_score: null, model_used: "structural-lines" }), // plan-included: 0; unscored: not in QC
    ];
    const r = aggregateInsights(rows, null, NOW);
    expect(r.totals.renders).toBe(3);
    expect(r.totals.totalCredits).toBe(18);
    expect(r.totals.avgQc).toBeCloseTo(0.75, 5); // (0.9+0.6)/2
    expect(r.totals.passRate).toBeCloseTo(0.5, 5); // 1 of 2 scored passes
    expect(r.totals.avgCreditsPerRender).toBe(6);
    expect(JSON.stringify(r)).not.toMatch(/cost|usd/i);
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
      row({ model_used: "seedream-4.5", project_id: "p2", project_title: "Two" }),
      row({ model_used: "nano-banana-pro", project_id: "p1", project_title: "One" }),
      row({ model_used: "nano-banana-pro", project_id: "p1", project_title: "One" }),
    ];
    const r = aggregateInsights(rows, null, NOW);
    expect(r.models[0].renders).toBe(2); // nano most used first
    expect(r.models[0].label).toContain("Nano");
    expect(r.perProject[0].projectId).toBe("p1"); // most credits first
    expect(r.perProject[0].totalCredits).toBe(30);
  });

  it("computes period-over-period previous window when ranged", () => {
    const rows = [
      row({ created_at: daysAgo(2) }), // current (within 7d)
      row({ created_at: daysAgo(3) }), // current
      row({ created_at: daysAgo(10), model_used: "seedream-4.5" }), // previous (7-14d)
    ];
    const r = aggregateInsights(rows, 7, NOW);
    expect(r.totals.renders).toBe(2);
    expect(r.previous).toEqual({ renders: 1, totalCredits: 3 });
  });

  it("does not compute previous when no range", () => {
    const r = aggregateInsights([row({})], null, NOW);
    expect(r.previous).toBeNull();
  });
});
