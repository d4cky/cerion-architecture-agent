import { describe, it, expect } from "vitest";
import { safeParseVerdict } from "../qc";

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
