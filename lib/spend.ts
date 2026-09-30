import type { SupabaseClient } from "@supabase/supabase-js";

export function aggregateCost(rows: { cost_usd?: number | null }[]): number {
  return rows.reduce((sum, r) => sum + Number(r.cost_usd ?? 0), 0);
}

/** Sum the estimated_cost_usd from a set of ai_call event payloads. */
export function aggregateAiCost(rows: { payload?: { estimated_cost_usd?: number | null } | null }[]): number {
  return rows.reduce((sum, r) => sum + Number(r.payload?.estimated_cost_usd ?? 0), 0);
}

/** UTC midnight ISO string for "today", the daily-cap reset boundary. */
export function todayStartIso(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

// ── Server-authoritative spend ledger ────────────────────────────────────────────────
// The spend_ledger table is service-role-only (0027) and is the single source of truth for
// the daily cap. It is written ONLY at trusted server chokepoints (the engine gateway on a
// successful model submit, and logAiCall for Gemini calls), so a client can neither inflate
// nor reset it. render_versions.cost_usd / events remain for display + operator dashboards.

/**
 * Record one unit of spend to the ledger. MUST be called with a service-role client — the table
 * is not writable by the browser roles. No-ops on non-positive/NaN cost. Never throws for a
 * missing user, but callers should still pass userId so per-user caps see the spend.
 */
export async function recordLedgerSpend(
  service: SupabaseClient,
  e: { userId?: string | null; kind: "fal" | "ai"; costUsd: number; model?: string | null; target?: string | null },
): Promise<void> {
  if (!Number.isFinite(e.costUsd) || e.costUsd <= 0) return;
  await service.from("spend_ledger").insert({
    user_id: e.userId ?? null,
    kind: e.kind,
    cost_usd: e.costUsd,
    model: e.model ?? null,
    request_target: e.target ?? null,
  });
}

/**
 * Sum today's (UTC) spend from the ledger. Pass `userId` for a per-user total (the tier cap);
 * omit it for the global all-users total (the backstop). Requires a service-role client because
 * the ledger has no RLS policy for the browser roles.
 *
 * Pre-0030 only: it doesn't know about released reservations. Enforcement and display go through
 * lib/usage/ledger.ts (spend_status / spend_reserve), which falls back to this when the SQL
 * functions aren't deployed.
 */
export async function sumLedgerTodayUsd(service: SupabaseClient, userId?: string): Promise<number> {
  const since = todayStartIso();
  let query = service.from("spend_ledger").select("cost_usd").gte("created_at", since);
  if (userId) query = query.eq("user_id", userId);
  const { data } = await query;
  return aggregateCost(data ?? []);
}
