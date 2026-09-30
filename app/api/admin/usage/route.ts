import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { todayStartIso } from "@/lib/spend";
import { globalCapUsd } from "@/lib/usage/limits";
import { buildAdminUsage, type EventRow, type LedgerRow, type ProfileRow, type RenderRow } from "@/lib/usage/admin";
import { requireAdmin } from "@/lib/admin/guard";

export const runtime = "nodejs";

/** Operator usage dashboard data. Admin-gated; elevated all-user reads via the service client. */
export async function GET() {
  const gate = await requireAdmin();
  if (!gate.ok) return NextResponse.json({ error: gate.status === 401 ? "unauthorized" : "forbidden" }, { status: gate.status });

  const service = createServiceClient();
  const since30 = new Date();
  since30.setUTCDate(since30.getUTCDate() - 30);
  const since30Iso = since30.toISOString();

  const [profilesRes, projectsRes, rendersRes, eventsRes, ledgerRes, settingsRes] = await Promise.all([
    service.from("profiles").select("id, email, tier, daily_spend_cap_usd, created_at"),
    service.from("projects").select("id, user_id"),
    service.from("render_versions").select("project_id, cost_usd, created_at, status").gte("created_at", since30Iso),
    service.from("events").select("user_id, type, payload, created_at").gte("created_at", since30Iso),
    // "*" rather than a column list so this works before and after 0030 adds released_at.
    service.from("spend_ledger").select("*").gte("created_at", since30Iso),
    service.from("site_settings").select("*").eq("id", true).maybeSingle(),
  ]);
  // The backstop lives in site_settings since 0030 (edited from cerion-hub); env is the fallback.
  const dbGlobalCap = (settingsRes.data as { daily_spend_cap_global_usd?: number | string | null } | null)
    ?.daily_spend_cap_global_usd;

  const data = buildAdminUsage({
    now: new Date(),
    todayStartIso: todayStartIso(),
    profiles: (profilesRes.data ?? []) as ProfileRow[],
    projects: (projectsRes.data ?? []) as { id: string; user_id: string }[],
    renders: (rendersRes.data ?? []) as RenderRow[],
    events: (eventsRes.data ?? []) as EventRow[],
    // Released reservations never ran (the provider refused the submit) — they aren't spend.
    ledger: ((ledgerRes.data ?? []) as (LedgerRow & { released_at?: string | null })[]).filter((r) => !r.released_at),
    globalCap:
      dbGlobalCap === undefined
        ? Number.isFinite(globalCapUsd()) ? globalCapUsd() : null
        : dbGlobalCap === null ? null : Number(dbGlobalCap),
  });

  return NextResponse.json(data);
}
