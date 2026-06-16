import { describe, it, expect } from "vitest";
import { shouldRefetchOnImageError, IMG_ERROR_REFETCH_COOLDOWN_MS } from "../imageRefetch";

describe("shouldRefetchOnImageError", () => {
  it("never refetches while a generation is in flight (prevents starving the save)", () => {
    expect(
      shouldRefetchOnImageError({ isGenerating: true, lastRefetchAt: 0, now: 1_000_000 }),
    ).toBe(false);
  });

  it("refetches on the first error when not generating", () => {
    expect(
      shouldRefetchOnImageError({ isGenerating: false, lastRefetchAt: 0, now: 50_000 }),
    ).toBe(true);
  });

  it("suppresses a second error inside the cooldown window (no storm)", () => {
    const lastRefetchAt = 100_000;
    expect(
      shouldRefetchOnImageError({
        isGenerating: false,
        lastRefetchAt,
        now: lastRefetchAt + IMG_ERROR_REFETCH_COOLDOWN_MS - 1,
      }),
    ).toBe(false);
  });

  it("allows another refetch once the cooldown has elapsed", () => {
    const lastRefetchAt = 100_000;
    expect(
      shouldRefetchOnImageError({
        isGenerating: false,
        lastRefetchAt,
        now: lastRefetchAt + IMG_ERROR_REFETCH_COOLDOWN_MS,
      }),
    ).toBe(true);
  });

  it("generating takes precedence even after the cooldown elapsed", () => {
    expect(
      shouldRefetchOnImageError({
        isGenerating: true,
        lastRefetchAt: 0,
        now: 10 * IMG_ERROR_REFETCH_COOLDOWN_MS,
      }),
    ).toBe(false);
  });

  it("honors a custom cooldown window", () => {
    const opts = { isGenerating: false, lastRefetchAt: 0, now: 500, cooldownMs: 1_000 };
    expect(shouldRefetchOnImageError(opts)).toBe(false);
    expect(shouldRefetchOnImageError({ ...opts, now: 1_000 })).toBe(true);
  });
});
