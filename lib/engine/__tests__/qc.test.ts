import { describe, it, expect } from "vitest";
import { safeParseVerdict, parseDimensions, computeQcScore } from "../qc";
import type { QcDimensions } from "../types";

// ─── Legacy safeParseVerdict (backward compat) ──────────────────────────────

describe("safeParseVerdict", () => {
  it("parses clean JSON", () => {
    const r = safeParseVerdict('{"score": 0.85, "reasons": ["good lighting"]}');
    expect(r.score).toBe(0.85);
    expect(r.reasons).toEqual(["good lighting"]);
  });

  it("strips ```json fences", () => {
    const r = safeParseVerdict('```json\n{"score": 0.6, "reasons": []}\n```');
    expect(r.score).toBe(0.6);
  });

  it("strips plain ``` fences", () => {
    const r = safeParseVerdict('```{"score": 0.4, "reasons": ["artifact"]}\n```');
    expect(r.score).toBe(0.4);
    expect(r.reasons).toEqual(["artifact"]);
  });

  it("returns score 0 for malformed JSON", () => {
    const r = safeParseVerdict("not json at all");
    expect(r.score).toBe(0);
    expect(r.reasons).toEqual([]);
  });

  it("returns score 0 for empty string", () => {
    const r = safeParseVerdict("");
    expect(r.score).toBe(0);
  });

  it("clamps score above 1 to 1", () => {
    const r = safeParseVerdict('{"score": 1.5, "reasons": []}');
    expect(r.score).toBe(1);
  });

  it("clamps score below 0 to 0", () => {
    const r = safeParseVerdict('{"score": -0.2, "reasons": []}');
    expect(r.score).toBe(0);
  });

  it("handles missing score field as 0", () => {
    const r = safeParseVerdict('{"reasons": ["no score"]}');
    expect(r.score).toBe(0);
    expect(r.reasons).toEqual(["no score"]);
  });

  it("handles non-array reasons as empty array", () => {
    const r = safeParseVerdict('{"score": 0.5, "reasons": "not an array"}');
    expect(r.reasons).toEqual([]);
  });

  it("handles leading prose before JSON", () => {
    const r = safeParseVerdict('Here is my evaluation:\n{"score": 0.7, "reasons": []}');
    // leading prose makes JSON.parse fail -> score 0 (defensive)
    expect(r.score).toBe(0);
  });
});

// ─── parseDimensions ─────────────────────────────────────────────────────────

describe("parseDimensions", () => {
  it("parses all five fields", () => {
    const d = parseDimensions(
      '{"adherence":0.9,"consistency":0.8,"realism":0.85,"artifact_free":0.95,"format":1.0,"reasons":["ok"]}',
    );
    expect(d.adherence).toBeCloseTo(0.9);
    expect(d.consistency).toBeCloseTo(0.8);
    expect(d.realism).toBeCloseTo(0.85);
    expect(d.artifact_free).toBeCloseTo(0.95);
    expect(d.format).toBeCloseTo(1.0);
  });

  it("defaults consistency to 1.0 when absent (text-to-image)", () => {
    const d = parseDimensions('{"adherence":0.9,"realism":0.8,"artifact_free":0.9,"format":1.0}');
    expect(d.consistency).toBe(1);
  });

  it("clamps values above 1 to 1", () => {
    const d = parseDimensions('{"adherence":1.5,"consistency":2.0,"realism":0.8,"artifact_free":0.9,"format":1.0}');
    expect(d.adherence).toBe(1);
    expect(d.consistency).toBe(1);
  });

  it("clamps values below 0 to 0", () => {
    const d = parseDimensions('{"adherence":-0.1,"consistency":0.8,"realism":0.8,"artifact_free":0.9,"format":1.0}');
    expect(d.adherence).toBe(0);
  });

  it("strips ```json fences", () => {
    const d = parseDimensions('```json\n{"adherence":0.8,"consistency":0.9,"realism":0.7,"artifact_free":0.9,"format":1.0}\n```');
    expect(d.adherence).toBeCloseTo(0.8);
  });

  it("returns all zeros for malformed JSON", () => {
    const d = parseDimensions("not json");
    expect(d.adherence).toBe(0);
    expect(d.consistency).toBe(1); // consistency defaults to 1
    expect(d.realism).toBe(0);
  });
});

// ─── computeQcScore ──────────────────────────────────────────────────────────

const perfect: QcDimensions = { adherence: 1, consistency: 1, realism: 1, artifact_free: 1, format: 1 };

describe("computeQcScore", () => {
  it("perfect score = 1.0", () => {
    expect(computeQcScore(perfect)).toBeCloseTo(1.0);
  });

  it("applies correct weights (0.40/0.25/0.20/0.10/0.05)", () => {
    const d: QcDimensions = { adherence: 1, consistency: 0, realism: 0, artifact_free: 0, format: 0 };
    // adherence alone: 1*0.40 = 0.40, but consistency=0 < 0.4 → veto → min(0.40, 0.50) = 0.40
    expect(computeQcScore(d)).toBeCloseTo(0.40);
  });

  it("relaxes consistency and rewards realism for lineart renders", () => {
    const d: QcDimensions = { adherence: 0.9, consistency: 0.2, realism: 0.95, artifact_free: 0.9, format: 1.0 };
    expect(computeQcScore(d, "photoreal_edit")).toBeLessThanOrEqual(0.5);
    expect(computeQcScore(d, "lineart_render")).toBeGreaterThan(0.75);
  });

  it("zero score = 0.0", () => {
    expect(computeQcScore({ adherence: 0, consistency: 0, realism: 0, artifact_free: 0, format: 0 })).toBe(0);
  });

  it("typical good result scores above 0.75", () => {
    const d: QcDimensions = { adherence: 0.9, consistency: 0.85, realism: 0.8, artifact_free: 0.95, format: 1.0 };
    // 0.9*0.40 + 0.85*0.25 + 0.8*0.20 + 0.95*0.10 + 1.0*0.05
    // = 0.360 + 0.2125 + 0.160 + 0.095 + 0.05 = 0.8775
    expect(computeQcScore(d)).toBeCloseTo(0.8775);
    expect(computeQcScore(d)).toBeGreaterThan(0.75);
  });

  it("veto: consistency < 0.4 caps score at 0.5", () => {
    const d: QcDimensions = { adherence: 0.95, consistency: 0.3, realism: 0.9, artifact_free: 0.9, format: 1.0 };
    const raw = 0.95 * 0.40 + 0.3 * 0.25 + 0.9 * 0.20 + 0.9 * 0.10 + 1.0 * 0.05;
    expect(raw).toBeGreaterThan(0.5); // would pass without veto
    expect(computeQcScore(d)).toBeLessThanOrEqual(0.5); // capped by veto
    expect(computeQcScore(d)).toBeLessThan(0.75); // still fails
  });

  it("veto: adherence < 0.3 caps score at 0.5", () => {
    const d: QcDimensions = { adherence: 0.2, consistency: 0.9, realism: 0.9, artifact_free: 0.9, format: 1.0 };
    expect(computeQcScore(d)).toBeLessThanOrEqual(0.5);
  });

  it("veto fires on wrong building: pretty render but consistency=0.2", () => {
    const d: QcDimensions = { adherence: 0.9, consistency: 0.2, realism: 1.0, artifact_free: 1.0, format: 1.0 };
    expect(computeQcScore(d)).toBeLessThanOrEqual(0.5);
    expect(computeQcScore(d)).toBeLessThan(0.75);
  });

  it("no veto when both gates are above threshold", () => {
    const d: QcDimensions = { adherence: 0.5, consistency: 0.5, realism: 0.5, artifact_free: 0.5, format: 0.5 };
    // 0.5 * (0.40+0.25+0.20+0.10+0.05) = 0.5 — no veto needed
    expect(computeQcScore(d)).toBeCloseTo(0.5);
  });
});
