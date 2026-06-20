// Per-key request limiting. Two layers:
//  - checkRateLimit / inMemory: best-effort, single warm serverless instance.
//  - consumeRateLimit: distributed via Postgres (survives across instances), the real
//    anti-bulk/anti-spam guard, with graceful fallback to in-memory.
import { createServiceClient } from "@/lib/supabase/service";

const WINDOW_MS = 60_000;
const LIMIT = Number(process.env.RATE_LIMIT_PER_MIN ?? 10);
const hits = new Map<string, number[]>();

/** Parametrised in-memory sliding window. */
function inMemory(key: string, limit: number, windowMs: number): boolean {
  if (!Number.isFinite(limit) || limit <= 0) return true;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

/** Legacy in-memory guard (default LIMIT/min). Kept for callers that haven't moved
 *  to the distributed limiter, and used as the fallback below. */
export function checkRateLimit(userId: string): boolean {
  return inMemory(userId, LIMIT, WINDOW_MS);
}

/**
 * Distributed fixed-window limit backed by Postgres (atomic `consume_rate_limit` RPC).
 * Enforced across all serverless instances, so spreading requests can't bypass it.
 * Degrades to the in-memory limiter when the RPC/table is unavailable (e.g. the
 * migration hasn't been applied yet), so it's always safe to call.
 *
 * @param key      stable identity, e.g. `${userId}:enhance`
 * @param limit    max requests per window
 * @param windowMs window size in ms (default 60s)
 */
export async function consumeRateLimit(key: string, limit: number, windowMs = WINDOW_MS): Promise<boolean> {
  if (!Number.isFinite(limit) || limit <= 0) return true;
  const window = Math.floor(Date.now() / windowMs);
  try {
    const sb = createServiceClient();
    const { data, error } = await sb.rpc("consume_rate_limit", {
      p_bucket: key,
      p_limit: limit,
      p_window: window,
    });
    if (error) return inMemory(key, limit, windowMs);
    return data === true;
  } catch {
    return inMemory(key, limit, windowMs);
  }
}
