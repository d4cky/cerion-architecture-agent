import { describe, it, expect } from "vitest";
import { safeParseVerdict } from "../qc";

describe("safeParseVerdict", () => {
  it("parses clean JSON", () => {
    const r = safeParseVerdict('{"score": 0.8, "reasons": ["good"]}');
    expect(r.score).toBe(0.8);
    expect(r.reasons).toEqual(["good"]);
  });

  it("strips ```json fences", () => {
    const r = safeParseVerdict('```json\n{"score": 0.7, "reasons": []}\n```');
    expect(r.score).toBe(0.7);
  });

  it("strips plain ``` fences", () => {
    const r = safeParseVerdict('```{"score": 0.5, "reasons": ["artifact"]}\n```');
    expect(r.score).toBe(0.5);
  });

  it("returns score 0 for malformed JSON", () => {
    const r = safeParseVerdict("not valid json");
    expect(r.score).toBe(0);
    expect(r.reasons).toEqual([]);
  });

  it("returns score 0 for empty string", () => {
    const r = safeParseVerdict("");
    expect(r.score).toBe(0);
  });

  it("returns score 0 for leading prose", () => {
    const r = safeParseVerdict('Here is my score:\n{"score": 0.6, "reasons": []}');
    expect(r.score).toBe(0);
  });

  it("clamps score above 1 to 1", () => {
    const r = safeParseVerdict('{"score": 1.5, "reasons": []}');
    expect(r.score).toBe(1);
  });
});
