import { describe, expect, it } from "vitest";
import { formatQcScore, isFiniteNumber, normalizeQcScore } from "@/lib/ui/formatNumber";

describe("formatNumber", () => {
  it("isFiniteNumber rejects null and undefined", () => {
    expect(isFiniteNumber(null)).toBe(false);
    expect(isFiniteNumber(undefined)).toBe(false);
    expect(isFiniteNumber(0.82)).toBe(true);
  });

  it("formatQcScore returns null for nullish scores", () => {
    expect(formatQcScore(null)).toBeNull();
    expect(formatQcScore(undefined)).toBeNull();
    expect(formatQcScore(0.82)).toBe("0.82");
  });

  it("normalizeQcScore coerces numeric strings", () => {
    expect(normalizeQcScore(null)).toBeNull();
    expect(normalizeQcScore("0.75")).toBe(0.75);
    expect(normalizeQcScore("nope")).toBeNull();
  });
});
