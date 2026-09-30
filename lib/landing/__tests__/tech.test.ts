import { describe, it, expect } from "vitest";
import { RACE, TRACE, race } from "@/lib/landing/tech";
import { modelPrices, productFacts, qcWeightsByWorkflow } from "@/lib/landing/facts";

describe("the ledger race", () => {
  it("admits exactly what fits when reservations are atomic (the migration test's assertion)", () => {
    const r = race("atomic", RACE.requests, RACE.costUsd, RACE.capUsd);
    expect(r.admitted.filter(Boolean)).toHaveLength(3);
    expect(r.spentUsd).toBe(0.45);
    expect(r.admitted.slice(0, 3)).toEqual([true, true, true]);
  });

  it("lets every request through in the check-then-write worst case", () => {
    const r = race("checkThenWrite", RACE.requests, RACE.costUsd, RACE.capUsd);
    expect(r.admitted.every(Boolean)).toBe(true);
    expect(r.spentUsd).toBe(3);
  });

  it("admits a request that lands exactly on the cap, and nothing with $0 left", () => {
    expect(race("atomic", 3, 0.25, 0.5).admitted).toEqual([true, true, false]);
    expect(race("atomic", 2, 0.03, 0).admitted).toEqual([false, false]);
  });
});

describe("the trace", () => {
  it("is ordered, contiguous and spans the whole axis", () => {
    expect(TRACE[0].start).toBe(0);
    expect(TRACE.at(-1)!.end).toBe(1);
    for (let i = 1; i < TRACE.length; i++) expect(TRACE[i].start).toBeCloseTo(TRACE[i - 1].end);
    for (const s of TRACE) expect(s.end).toBeGreaterThan(s.start);
  });

  it("reserves spend before generating", () => {
    const at = (id: string) => TRACE.findIndex((s) => s.id === id);
    expect(at("reserve")).toBeLessThan(at("generate"));
    expect(at("generate")).toBeLessThan(at("qc"));
  });
});

describe("facts", () => {
  it("QC weights sum to 1 for every workflow", () => {
    for (const w of qcWeightsByWorkflow()) {
      expect(w.weights.reduce((s, x) => s + x.weight, 0)).toBeCloseTo(1);
    }
  });

  it("come from the product's own config", () => {
    const f = productFacts();
    expect(f.models).toBeGreaterThan(0);
    expect(f.workflows).toBe(4);
    expect(f.cheapestUsd).toBeGreaterThan(0);
  });

  it("price the planner by display name, never by provider id", () => {
    const prices = modelPrices();
    expect(prices.length).toBeGreaterThan(0);
    for (const p of prices) {
      expect(p.label).not.toMatch(/\//);
      expect(p.costUsd).toBeGreaterThan(0);
    }
  });
});
