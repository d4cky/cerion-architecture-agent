// Free-tier abuse guard: per-user sliding window, in memory.
// NOTE: in-memory = best-effort per serverless instance. For real enforcement at
// scale, swap this single function for Upstash Redis (see spec scale-up table).
const WINDOW_MS = 60_000;
const LIMIT = Number(process.env.RATE_LIMIT_PER_MIN ?? 10);
const hits = new Map<string, number[]>();

export function checkRateLimit(userId: string): boolean {
  if (!Number.isFinite(LIMIT) || LIMIT <= 0) return true;
  const now = Date.now();
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) {
    hits.set(userId, recent);
    return false;
  }
  recent.push(now);
  hits.set(userId, recent);
  return true;
}
