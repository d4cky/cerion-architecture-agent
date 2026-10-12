/**
 * Retry with exponential backoff + full jitter for transient upstream errors (429 / 5xx).
 * Pure and dependency-free so it is unit-testable with an injected sleep and RNG.
 */

export interface RetryOptions {
  /** Total attempts including the first one (capped). */
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Label used in logs, e.g. "gemini:gemini-3.1-flash-lite". Never put secrets here. */
  label?: string;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  log?: (msg: string) => void;
}

/** HTTP-ish status from an SDK/fetch error, if one can be found. */
export function errorStatus(e: unknown): number | undefined {
  if (e && typeof e === "object") {
    const o = e as { status?: unknown; code?: unknown };
    for (const v of [o.status, o.code]) if (typeof v === "number" && v >= 100 && v < 600) return v;
  }
  const m = (e instanceof Error ? e.message : String(e)).match(/\b(429|5\d\d)\b/);
  return m ? Number(m[1]) : undefined;
}

export function isRetryable(e: unknown): boolean {
  const status = errorStatus(e);
  if (status !== undefined) return status === 429 || (status >= 500 && status < 600);
  return /UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|ECONNRESET|ETIMEDOUT|fetch failed/i.test(
    e instanceof Error ? e.message : String(e),
  );
}

/** Delay before retry number `retry` (1-based): random in [0, min(max, base * 2^(retry-1))]. */
export function backoffDelay(retry: number, baseDelayMs: number, maxDelayMs: number, random: () => number = Math.random): number {
  const cap = Math.min(maxDelayMs, baseDelayMs * 2 ** (retry - 1));
  return Math.floor(random() * cap);
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Only the first line, trimmed — upstream messages can be long; keys never appear in them. */
export const shortError = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0].slice(0, 200);

export async function withRetry<T>(fn: (attempt: number) => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const maxAttempts = Math.max(1, Math.min(opts.maxAttempts ?? 3, 6));
  const base = opts.baseDelayMs ?? 500;
  const maxDelay = opts.maxDelayMs ?? 8_000;
  const sleep = opts.sleep ?? defaultSleep;
  const log = opts.log ?? ((m: string) => console.warn(m));
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (e) {
      if (attempt >= maxAttempts || !isRetryable(e)) throw e;
      const delay = backoffDelay(attempt, base, maxDelay, opts.random);
      log(`[ai] ${opts.label ?? "call"} attempt ${attempt}/${maxAttempts} failed (${shortError(e)}); retrying in ${delay}ms`);
      await sleep(delay);
    }
  }
}
