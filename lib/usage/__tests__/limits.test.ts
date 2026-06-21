import { describe, it, expect } from "vitest";
import { resolveDailyCap, isValidCap, isCustomCap, MAX_DAILY_CAP_USD } from "@/lib/usage/limits";

describe("resolveDailyCap", () => {
  it("uses the fallback when no cap is stored", () => {
    expect(resolveDailyCap(null, 2)).toBe(2);
    expect(resolveDailyCap(undefined, 5)).toBe(5);
  });
  it("uses a valid stored cap (including 0 to pause)", () => {
    expect(resolveDailyCap(12.5, 2)).toBe(12.5);
    expect(resolveDailyCap(0, 2)).toBe(0);
  });
  it("falls back on a negative or non-finite stored cap", () => {
    expect(resolveDailyCap(-3, 2)).toBe(2);
    expect(resolveDailyCap(Number.NaN, 2)).toBe(2);
  });
  it("clamps a stored cap to the hard ceiling", () => {
    expect(resolveDailyCap(99999, 2)).toBe(MAX_DAILY_CAP_USD);
  });
});

describe("isValidCap", () => {
  it("accepts $0..$1000 numbers", () => {
    expect(isValidCap(0)).toBe(true);
    expect(isValidCap(20)).toBe(true);
    expect(isValidCap(1000)).toBe(true);
  });
  it("rejects out-of-range and non-numbers", () => {
    expect(isValidCap(-1)).toBe(false);
    expect(isValidCap(1001)).toBe(false);
    expect(isValidCap("20")).toBe(false);
    expect(isValidCap(Number.NaN)).toBe(false);
  });
});

describe("isCustomCap", () => {
  it("is true only when a valid override is stored", () => {
    expect(isCustomCap(0)).toBe(true);
    expect(isCustomCap(20)).toBe(true);
    expect(isCustomCap(null)).toBe(false);
    expect(isCustomCap(undefined)).toBe(false);
    expect(isCustomCap(-5)).toBe(false);
  });
});
