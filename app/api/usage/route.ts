import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { aggregateUsage, type UsageRow } from "@/lib/usage/aggregate";

export type { UsageSummary, UsageModelStat, UsageDailyPoint } from "@/lib/usage/aggregate";

/**
 * Account-level usage metering for the calling user. RLS scopes render_versions to the
 * user's own projects (including trashed — the spend was still incurred), so no explicit
 * user filter is needed. Returns lifetime + month + last-30-day rollups and a daily series.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("render_versions")
    .select("model_used, cost_usd, created_at, resolution");
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });

  // History only. Today's limit and remaining budget come from GET /api/spend (the ledger) — this
  // used to return a `dailyCap` from a legacy env var that disagreed with what was enforced.
  return NextResponse.json(aggregateUsage((data ?? []) as UsageRow[]));
}
