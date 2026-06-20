import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { aggregateInsights, type InsightsRow } from "@/lib/insights/aggregate";

export type {
  InsightsResponse,
  InsightsModelStat,
  InsightsProjectStat,
  InsightsDailyPoint,
  InsightsBucket,
} from "@/lib/insights/aggregate";

type Row = {
  model_used: string | null;
  qc_score: number | null;
  cost_usd: number | null;
  created_at: string;
  resolution: string | null;
  project_id: string;
  projects: { title: string } | { title: string }[];
};

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const daysParam = Number(req.nextUrl.searchParams.get("days"));
  const rangeDays = Number.isFinite(daysParam) && daysParam > 0 ? daysParam : null;

  // When a range is set, also pull the preceding window of equal length for deltas.
  const fetchSince = rangeDays ? new Date(Date.now() - rangeDays * 2 * 86_400_000).toISOString() : null;

  let query = supabase
    .from("render_versions")
    .select("model_used, qc_score, cost_usd, created_at, resolution, project_id, projects!inner(title, user_id, deleted_at)")
    .eq("projects.user_id", user.id)
    .is("projects.deleted_at", null)
    .eq("status", "ready");
  if (fetchSince) query = query.gte("created_at", fetchSince);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });

  const rows: InsightsRow[] = ((data ?? []) as unknown as Row[]).map((r) => {
    const project = Array.isArray(r.projects) ? r.projects[0] : r.projects;
    return {
      model_used: r.model_used,
      qc_score: r.qc_score,
      cost_usd: r.cost_usd,
      created_at: r.created_at,
      resolution: r.resolution,
      project_id: r.project_id,
      project_title: project?.title ?? "Untitled",
    };
  });

  return NextResponse.json(aggregateInsights(rows, rangeDays));
}
