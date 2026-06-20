import { describe, it, expect } from "vitest";
import { retrieveKnowledge, KNOWLEDGE_BASE, DEFAULT_QUALITY_BOOSTERS } from "../knowledgeBase";

describe("KNOWLEDGE_BASE integrity", () => {
  it("every entry is well-formed", () => {
    expect(KNOWLEDGE_BASE.length).toBeGreaterThan(0);
    for (const e of KNOWLEDGE_BASE) {
      expect(e.term.length).toBeGreaterThan(0);
      expect(e.keywords.length).toBeGreaterThan(0);
      expect(e.prompt.length).toBeGreaterThan(0);
      expect(e.keywords.every((k) => k.trim().length > 0)).toBe(true);
    }
  });
  it("terms are unique", () => {
    const terms = KNOWLEDGE_BASE.map((e) => e.term);
    expect(new Set(terms).size).toBe(terms.length);
  });
  it("has non-empty default boosters", () => {
    expect(DEFAULT_QUALITY_BOOSTERS.length).toBeGreaterThan(0);
  });
});

describe("retrieveKnowledge — matching", () => {
  it("returns [] for empty / whitespace / nullish instructions", () => {
    expect(retrieveKnowledge("")).toEqual([]);
    expect(retrieveKnowledge("   ")).toEqual([]);
    // @ts-expect-error exercising the nullish guard
    expect(retrieveKnowledge(undefined)).toEqual([]);
  });

  it("matches a single keyword", () => {
    const r = retrieveKnowledge("add some concrete walls");
    expect(r.map((e) => e.term)).toContain("concrete");
  });

  it("matches multi-word phrases", () => {
    expect(retrieveKnowledge("shoot at golden hour").map((e) => e.term)).toContain("golden hour");
  });

  it("is case-insensitive", () => {
    expect(retrieveKnowledge("MARBLE FLOORS").map((e) => e.term)).toContain("marble");
  });

  it("matches via aliases", () => {
    expect(retrieveKnowledge("a cloudy afternoon").map((e) => e.term)).toContain("overcast");
    expect(retrieveKnowledge("wooden beams").map((e) => e.term)).toContain("timber");
  });

  it("respects word boundaries (no substring false positives)", () => {
    // "rain" must not fire inside "training"
    expect(retrieveKnowledge("a training room").map((e) => e.term)).not.toContain("rain");
    // but "rainy" (an alias) should
    expect(retrieveKnowledge("a rainy street").map((e) => e.term)).toContain("rain");
  });

  it("dedupes: two keywords of the same entry yield it once", () => {
    const r = retrieveKnowledge("golden hour at sunset");
    expect(r.filter((e) => e.term === "golden hour")).toHaveLength(1);
  });

  it("returns matches in KNOWLEDGE_BASE order (deterministic)", () => {
    const r = retrieveKnowledge("minimalist glass and concrete");
    const order = r.map((e) => e.term);
    // concrete precedes glass precedes minimalist in the KB
    expect(order.indexOf("concrete")).toBeLessThan(order.indexOf("glass"));
    expect(order.indexOf("glass")).toBeLessThan(order.indexOf("minimalist"));
  });

  it("caps results at the default max (6)", () => {
    const r = retrieveKnowledge("golden hour concrete timber glass marble brick minimalist luxury");
    expect(r).toHaveLength(6);
  });

  it("honours a custom max", () => {
    expect(retrieveKnowledge("concrete timber glass marble", { max: 2 })).toHaveLength(2);
    expect(retrieveKnowledge("concrete timber glass marble", { max: 0 })).toHaveLength(0);
  });

  it("does not throw on regex-special characters in the instruction", () => {
    expect(() => retrieveKnowledge("make it cozy (please) [v2] a+b*c?")).not.toThrow();
    expect(retrieveKnowledge("make it cozy (please)").map((e) => e.term)).toContain("cozy");
  });

  it("returns [] when nothing matches", () => {
    expect(retrieveKnowledge("xyzzy plugh frobnicate")).toEqual([]);
  });
});
