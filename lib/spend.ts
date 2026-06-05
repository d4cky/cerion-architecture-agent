import type { SupabaseClient } from "@supabase/supabase-js";

export function aggregateCost(rows: { cost_usd?: number | null }[]): number {
  return rows.reduce((sum, r) => sum + Number(r.cost_usd ?? 0), 0);
}

// Sum all render cost recorded today (UTC) for the calling user.
// Uses the RLS-scoped server client so no explicit userId filter is needed.
export async function sumTodayCostUsd(supabase: SupabaseClient): Promise<number> {
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);

  const { data } = await supabase
    .from("render_versions")
    .select("cost_usd")
    .gte("created_at", todayStart.toISOString());

  return aggregateCost(data ?? []);
}
