import { describe, it, expect, vi } from "vitest";
import { backoffDelay, errorStatus, isRetryable, withRetry } from "../retry";

const err = (status: number) => Object.assign(new Error(`status ${status}`), { status });

describe("retry", () => {
  it("classifies 429 and 5xx as retryable, 4xx as not", () => {
    expect(isRetryable(err(429))).toBe(true);
    expect(isRetryable(err(503))).toBe(true);
    expect(isRetryable(new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}'))).toBe(true);
    expect(isRetryable(err(400))).toBe(false);
    expect(isRetryable(new Error("invalid argument"))).toBe(false);
    expect(errorStatus(new Error("got 502 Bad Gateway"))).toBe(502);
  });

  it("grows the backoff exponentially with jitter, capped", () => {
    expect(backoffDelay(1, 500, 8000, () => 0.999)).toBe(499);
    expect(backoffDelay(3, 500, 8000, () => 0.999)).toBe(1998);
    expect(backoffDelay(10, 500, 8000, () => 0.999)).toBe(7992);
    expect(backoffDelay(2, 500, 8000, () => 0)).toBe(0);
  });

  it("retries transient failures up to the attempt cap, sleeping between attempts", async () => {
    const sleep = vi.fn(async () => {});
    const fn = vi.fn(async () => {
      throw err(503);
    });
    await expect(withRetry(fn, { maxAttempts: 3, baseDelayMs: 100, sleep, random: () => 0.5, log: () => {} })).rejects.toThrow("503");
    expect(fn).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[50], [100]]);
  });

  it("returns as soon as an attempt succeeds and does not retry non-transient errors", async () => {
    let n = 0;
    const ok = await withRetry(async () => (++n < 2 ? Promise.reject(err(429)) : "ok"), { sleep: async () => {}, log: () => {} });
    expect(ok).toBe("ok");
    const bad = vi.fn(async () => {
      throw err(400);
    });
    await expect(withRetry(bad, { sleep: async () => {}, log: () => {} })).rejects.toThrow();
    expect(bad).toHaveBeenCalledTimes(1);
  });
});
