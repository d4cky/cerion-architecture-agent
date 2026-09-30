import { describe, it, expect } from "vitest";
import { TRACE } from "@/lib/landing/tech";
import { modelCredits, productFacts, qcWeightsByWorkflow } from "@/lib/landing/facts";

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
    expect(f.cheapestCredits).toBeGreaterThan(0);
  });

  it("price the planner in credits by display name, never by provider id or dollars", () => {
    const prices = modelCredits();
    expect(prices.length).toBeGreaterThan(0);
    for (const p of prices) {
      expect(p.label).not.toMatch(/\//);
      expect(p.credits).toBeGreaterThan(0);
      expect(p).not.toHaveProperty("costUsd");
    }
  });
});
