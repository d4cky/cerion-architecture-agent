import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { todayStartIso } from "@/lib/spend";
import { globalCapUsd } from "@/lib/usage/limits";
import { buildAdminUsage, type EventRow, type ProfileRow, type RenderRow } from "@/lib/usage/admin";

export const runtime = "nodejs";

/** Has this request's user got tier='admin'? Read via RLS (own profile only). */
async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, status: 401 };
  const { data } = await supabase.from("profiles").select("tier").eq("id", user.id).maybeSingle();
  if ((data as { tier?: string } | null)?.tier !== "admin") return { ok: false as const, status: 403 };
  return { ok: true as const, userId: user.id };
}

/** Operator usage dashboard data. Admin-gated; elevated all-user reads via the service client. */
export async function GET() {
  const gate = await requireAdmin();
  if (!gate.ok) return NextResponse.json({ error: gate.status === 401 ? "unauthorized" : "forbidden" }, { status: gate.status });

  const service = createServiceClient();
  const since30 = new Date();
  since30.setUTCDate(since30.getUTCDate() - 30);
  const since30Iso = since30.toISOString();

  const [profilesRes, projectsRes, rendersRes, eventsRes] = await Promise.all([
    service.from("profiles").select("id, email, tier, daily_spend_cap_usd, created_at"),
    service.from("projects").select("id, user_id"),
    service.from("render_versions").select("project_id, cost_usd, created_at, status").gte("created_at", since30Iso),
    service.from("events").select("user_id, type, payload, created_at").gte("created_at", since30Iso),
  ]);

  const data = buildAdminUsage({
    now: new Date(),
    todayStartIso: todayStartIso(),
    profiles: (profilesRes.data ?? []) as ProfileRow[],
    projects: (projectsRes.data ?? []) as { id: string; user_id: string }[],
    renders: (rendersRes.data ?? []) as RenderRow[],
    events: (eventsRes.data ?? []) as EventRow[],
    globalCap: globalCapUsd(),
  });

  return NextResponse.json(data);
}
