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

// Sum all spend recorded today (UTC) for the calling user: fal renders + AI (Gemini) calls.
// Uses the RLS-scoped server client so no explicit userId filter is needed.
export async function sumTodayCostUsd(supabase: SupabaseClient): Promise<number> {
  const since = todayStartIso();

  const [renders, aiCalls] = await Promise.all([
    supabase.from("render_versions").select("cost_usd").gte("created_at", since),
    supabase.from("events").select("payload").eq("type", "ai_call").gte("created_at", since),
  ]);

  return aggregateCost(renders.data ?? []) + aggregateAiCost(aiCalls.data ?? []);
}
