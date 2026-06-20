import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { checkRateLimit } from "../ratelimit";

// Default LIMIT is 10/min (RATE_LIMIT_PER_MIN unset in test env). Each test uses a
// unique user id because the limiter's hit map is module-level and persists.
describe("checkRateLimit — sliding window", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });
  afterEach(() => vi.useRealTimers());

  it("allows up to the limit, then blocks", () => {
    const u = "user-a";
    for (let i = 0; i < 10; i++) expect(checkRateLimit(u)).toBe(true);
    expect(checkRateLimit(u)).toBe(false);
    expect(checkRateLimit(u)).toBe(false);
  });

  it("frees up once the full 60s window slides past", () => {
    const u = "user-b";
    for (let i = 0; i < 10; i++) checkRateLimit(u);
    expect(checkRateLimit(u)).toBe(false);
    vi.setSystemTime(60_001);
    expect(checkRateLimit(u)).toBe(true);
  });

  it("isolates counts per user", () => {
    const a = "user-c";
    const b = "user-d";
    for (let i = 0; i < 10; i++) checkRateLimit(a);
    expect(checkRateLimit(a)).toBe(false);
    expect(checkRateLimit(b)).toBe(true);
  });

  it("expires hits individually as the window rolls (one slot freed at a time)", () => {
    const u = "user-e";
    checkRateLimit(u); // t=0  -> 1 hit
    vi.setSystemTime(1000);
    for (let i = 0; i < 9; i++) checkRateLimit(u); // t=1000 -> 10 hits total
    expect(checkRateLimit(u)).toBe(false);
    vi.setSystemTime(60_001); // only the t=0 hit has aged out
    expect(checkRateLimit(u)).toBe(true); // exactly one slot freed
    expect(checkRateLimit(u)).toBe(false); // and immediately full again
  });
});

describe("checkRateLimit — disabled by config", () => {
  it("never blocks when RATE_LIMIT_PER_MIN <= 0", async () => {
    vi.resetModules();
    const prev = process.env.RATE_LIMIT_PER_MIN;
    process.env.RATE_LIMIT_PER_MIN = "0";
    const { checkRateLimit: cr } = await import("../ratelimit");
    for (let i = 0; i < 100; i++) expect(cr("flood")).toBe(true);
    if (prev === undefined) delete process.env.RATE_LIMIT_PER_MIN;
    else process.env.RATE_LIMIT_PER_MIN = prev;
  });
});
