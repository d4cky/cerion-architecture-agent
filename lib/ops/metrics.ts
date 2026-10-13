import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { globalCapUsd } from "@/lib/usage/limits";

// Aggregates only: every function returns counts or sums, never rows, ids, emails or prompts.

const HOUR = 3_600_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

type Filter = (q: ReturnType<ReturnType<SupabaseClient["from"]>["select"]>) => unknown;

async function count(sb: SupabaseClient, table: string, filter: Filter = (q) => q): Promise<number> {
  const q = filter(sb.from(table).select("*", { count: "exact", head: true })) as PromiseLike<{
    count: number | null;
    error: unknown;
  }>;
  const { count: n, error } = await q;
  if (error) throw error;
  return n ?? 0;
}

export async function usersBlock(sb: SupabaseClient) {
  const [total, approved, pending_approval, new_24h, new_7d] = await Promise.all([
    count(sb, "profiles"),
    count(sb, "profiles", (q) => q.eq("approved", true)),
    count(sb, "profiles", (q) => q.eq("approved", false)),
    count(sb, "profiles", (q) => q.gte("created_at", ago(24 * HOUR))),
    count(sb, "profiles", (q) => q.gte("created_at", ago(7 * 24 * HOUR))),
  ]);
  return { total, approved, pending_approval, new_24h, new_7d };
}

export async function funnelBlock(sb: SupabaseClient) {
  const { data, error } = await sb.rpc("control_funnel");
  if (error) throw error;
  return data;
}

export async function rendersBlock(sb: SupabaseClient) {
  const since7 = ago(7 * 24 * HOUR);
  const rv = (f: Filter) => count(sb, "render_versions", f);
  const sources = ["revise", "board", "compare", "final"] as const;
  const [last_24h, last_7d, qc_scored_7d, qc_pass_7d, qc_unscored_7d, ...bySource] = await Promise.all([
    rv((q) => q.gte("created_at", ago(24 * HOUR))),
    rv((q) => q.gte("created_at", since7)),
    rv((q) => q.gte("created_at", since7).not("qc_score", "is", null)),
    rv((q) => q.gte("created_at", since7).gte("qc_score", 0.75)),
    rv((q) => q.gte("created_at", since7).eq("status", "ready").is("qc_score", null)),
    ...sources.map((s) => rv((q) => q.gte("created_at", since7).eq("source", s))),
  ]);
  const by_source_7d = Object.fromEntries(sources.map((s, i) => [s, bySource[i]])) as Record<(typeof sources)[number], number>;
  return { last_24h, last_7d, by_source_7d, qc_scored_7d, qc_pass_7d, qc_unscored_7d };
}

async function ledgerSum(sb: SupabaseClient, sinceIso: string): Promise<number> {
  const { data, error } = await sb.from("spend_ledger").select("cost_usd").gte("created_at", sinceIso);
  if (error) throw error;
  const sum = (data ?? []).reduce((s, r: { cost_usd: number | string | null }) => s + Number(r.cost_usd ?? 0), 0);
  return Math.round(sum * 10_000) / 10_000;
}

export async function spendBlock(sb: SupabaseClient) {
  const [last_24h, last_7d] = await Promise.all([ledgerSum(sb, ago(24 * HOUR)), ledgerSum(sb, ago(7 * 24 * HOUR))]);
  return { last_24h, last_7d, daily_cap_global: globalCapUsd() };
}

export async function errorsBlock(sb: SupabaseClient) {
  const ev = (f: Filter) => count(sb, "events", (q) => f(q.eq("type", "server_error")));
  const [last_1h, last_24h, rows] = await Promise.all([
    ev((q) => q.gte("created_at", ago(HOUR))),
    ev((q) => q.gte("created_at", ago(24 * HOUR))),
    sb
      .from("events")
      .select("route:payload->>route, code:payload->>code")
      .eq("type", "server_error")
      .gte("created_at", ago(24 * HOUR))
      .limit(5000),
  ]);
  if (rows.error) throw rows.error;
  const tally = new Map<string, { route: string; code: string; count: number }>();
  for (const r of (rows.data ?? []) as unknown as { route: string | null; code: string | null }[]) {
    const route = String(r.route ?? "unknown");
    const code = String(r.code ?? "unknown");
    const k = `${route}\u0000${code}`;
    tally.set(k, { route, code, count: (tally.get(k)?.count ?? 0) + 1 });
  }
  const top_24h = [...tally.values()].sort((a, b) => b.count - a.count).slice(0, 10);
  return { last_1h, last_24h, top_24h };
}
