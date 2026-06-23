import { describe, it, expect, afterEach } from "vitest";
import {
  resolveDailyCap,
  isValidCap,
  isCustomCap,
  MAX_DAILY_CAP_USD,
  asTier,
  tierCapUsd,
  effectiveUserCap,
  globalCapUsd,
} from "@/lib/usage/limits";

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

const ENV = { ...process.env };
afterEach(() => {
  process.env = { ...ENV };
});

describe("asTier", () => {
  it("passes through valid tiers", () => {
    expect(asTier("paid")).toBe("paid");
    expect(asTier("admin")).toBe("admin");
    expect(asTier("trial")).toBe("trial");
  });
  it("defaults unknown/garbage to the most restrictive tier", () => {
    expect(asTier("hacker")).toBe("trial");
    expect(asTier(null)).toBe("trial");
    expect(asTier(undefined)).toBe("trial");
  });
});

describe("tierCapUsd", () => {
  it("uses conservative defaults", () => {
    delete process.env.DAILY_SPEND_CAP_PER_USER_USD;
    delete process.env.DAILY_SPEND_CAP_PAID_USD;
    delete process.env.DAILY_SPEND_CAP_USD;
    expect(tierCapUsd("trial")).toBe(0.5);
    expect(tierCapUsd("paid")).toBe(5);
    expect(tierCapUsd("admin")).toBe(Infinity);
  });
  it("respects env overrides", () => {
    process.env.DAILY_SPEND_CAP_PER_USER_USD = "1.25";
    process.env.DAILY_SPEND_CAP_PAID_USD = "20";
    expect(tierCapUsd("trial")).toBe(1.25);
    expect(tierCapUsd("paid")).toBe(20);
  });
  it("falls back to the legacy single cap for trial when the new var is unset", () => {
    delete process.env.DAILY_SPEND_CAP_PER_USER_USD;
    process.env.DAILY_SPEND_CAP_USD = "3";
    expect(tierCapUsd("trial")).toBe(3);
  });
});

describe("effectiveUserCap", () => {
  it("admin is always uncapped regardless of a stored cap", () => {
    expect(effectiveUserCap("admin", 0)).toBe(Infinity);
    expect(effectiveUserCap("admin", 100)).toBe(Infinity);
  });
  it("uses the tier ceiling when no self-set cap", () => {
    delete process.env.DAILY_SPEND_CAP_PER_USER_USD;
    delete process.env.DAILY_SPEND_CAP_USD;
    expect(effectiveUserCap("trial", null)).toBe(0.5);
  });
  it("a self-set cap can only LOWER the ceiling, never raise it", () => {
    process.env.DAILY_SPEND_CAP_PER_USER_USD = "0.5";
    expect(effectiveUserCap("trial", 0.2)).toBe(0.2);
    expect(effectiveUserCap("trial", 50)).toBe(0.5);
  });
  it("treats a 0 self-set cap as a pause", () => {
    process.env.DAILY_SPEND_CAP_PAID_USD = "5";
    expect(effectiveUserCap("paid", 0)).toBe(0);
  });
});

describe("globalCapUsd", () => {
  it("defaults to $10", () => {
    delete process.env.DAILY_SPEND_CAP_GLOBAL_USD;
    expect(globalCapUsd()).toBe(10);
  });
  it("honours the env override", () => {
    process.env.DAILY_SPEND_CAP_GLOBAL_USD = "42";
    expect(globalCapUsd()).toBe(42);
  });
});
