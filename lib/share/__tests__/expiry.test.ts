import { describe, it, expect } from "vitest";
import { expiryFromDays, isExpired } from "@/lib/share/expiry";

const NOW = Date.parse("2026-06-17T12:00:00Z");

describe("expiryFromDays", () => {
  it("returns undefined to leave the field unchanged", () => {
    expect(expiryFromDays(undefined, NOW)).toBeUndefined();
  });

  it("returns null to clear the expiry", () => {
    expect(expiryFromDays(null, NOW)).toBeNull();
  });

  it("returns an ISO timestamp n days from now", () => {
    expect(expiryFromDays(7, NOW)).toBe(new Date(NOW + 7 * 86_400_000).toISOString());
  });
});

describe("isExpired", () => {
  it("treats null/undefined as never expiring", () => {
    expect(isExpired(null, NOW)).toBe(false);
    expect(isExpired(undefined, NOW)).toBe(false);
  });

  it("is true for a past timestamp", () => {
    expect(isExpired(new Date(NOW - 1000).toISOString(), NOW)).toBe(true);
  });

  it("is false for a future timestamp", () => {
    expect(isExpired(new Date(NOW + 86_400_000).toISOString(), NOW)).toBe(false);
  });
});
