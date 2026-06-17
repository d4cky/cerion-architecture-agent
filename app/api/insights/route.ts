import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { shortModelName } from "@/lib/ui/modelLabel";

export interface InsightsModelStat {
  modelId: string;
  label: string;
  renders: number;
  avgQc: number | null;
  passRate: number | null;
  totalCost: number;
}

export interface InsightsProjectStat {
  projectId: string;
  title: string;
  renders: number;
  avgQc: number | null;
  totalCost: number;
}

export interface InsightsDailyPoint {
  date: string; // YYYY-MM-DD
  renders: number;
  cost: number;
}

export interface InsightsBucket {
  label: string;
  count: number;
}

export interface InsightsResponse {
  rangeDays: number | null;
  totals: {
    renders: number;
    totalCost: number;
    avgQc: number | null;
    passRate: number | null; // share of scored renders with qc_score >= 0.7
    avgCostPerRender: number;
  };
  previous: { renders: number; totalCost: number } | null;
  models: InsightsModelStat[];
  perProject: InsightsProjectStat[];
  daily: InsightsDailyPoint[];
  qcBuckets: InsightsBucket[];
  resolutions: { draft: number; final: number };
}

const PASS_THRESHOLD = 0.7;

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
  const currentCutoff = rangeDays ? Date.now() - rangeDays * 86_400_000 : null;

  let query = supabase
    .from("render_versions")
    .select("model_used, qc_score, cost_usd, created_at, resolution, project_id, projects!inner(title, user_id, deleted_at)")
    .eq("projects.user_id", user.id)
    .is("projects.deleted_at", null)
    .eq("status", "ready");
  if (fetchSince) query = query.gte("created_at", fetchSince);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const all = ((data ?? []) as unknown as Row[]).filter((r) => r.model_used);
  const current = currentCutoff ? all.filter((r) => new Date(r.created_at).getTime() >= currentCutoff) : all;
  const prior = currentCutoff ? all.filter((r) => new Date(r.created_at).getTime() < currentCutoff) : [];

  const modelMap = new Map<string, { renders: number; qcSum: number; qcCount: number; pass: number; cost: number }>();
  const projectMap = new Map<string, { title: string; renders: number; qcSum: number; qcCount: number; cost: number }>();
  const dailyMap = new Map<string, { renders: number; cost: number }>();
  const buckets = { lo: 0, mid: 0, ok: 0, hi: 0 };
  const resolutions = { draft: 0, final: 0 };

  let totalCost = 0;
  let qcSum = 0;
  let qcCount = 0;
  let passCount = 0;

  for (const r of current) {
    const cost = r.cost_usd ?? 0;
    totalCost += cost;
    if (r.resolution === "final") resolutions.final += 1;
    else resolutions.draft += 1;

    const modelId = r.model_used ?? "unknown";
    const m = modelMap.get(modelId) ?? { renders: 0, qcSum: 0, qcCount: 0, pass: 0, cost: 0 };
    m.renders += 1;
    m.cost += cost;

    const project = Array.isArray(r.projects) ? r.projects[0] : r.projects;
    const p = projectMap.get(r.project_id) ?? { title: project?.title ?? "Untitled", renders: 0, qcSum: 0, qcCount: 0, cost: 0 };
    p.renders += 1;
    p.cost += cost;

    if (r.qc_score != null) {
      qcSum += r.qc_score;
      qcCount += 1;
      m.qcSum += r.qc_score;
      m.qcCount += 1;
      p.qcSum += r.qc_score;
      p.qcCount += 1;
      if (r.qc_score >= PASS_THRESHOLD) { passCount += 1; m.pass += 1; }
      if (r.qc_score < 0.5) buckets.lo += 1;
      else if (r.qc_score < 0.7) buckets.mid += 1;
      else if (r.qc_score < 0.85) buckets.ok += 1;
      else buckets.hi += 1;
    }
    modelMap.set(modelId, m);
    projectMap.set(r.project_id, p);

    const date = r.created_at.slice(0, 10);
    const d = dailyMap.get(date) ?? { renders: 0, cost: 0 };
    d.renders += 1;
    d.cost += cost;
    dailyMap.set(date, d);
  }

  const models: InsightsModelStat[] = [...modelMap.entries()]
    .map(([modelId, m]) => ({
      modelId,
      label: shortModelName(modelId) || modelId,
      renders: m.renders,
      avgQc: m.qcCount > 0 ? m.qcSum / m.qcCount : null,
      passRate: m.qcCount > 0 ? m.pass / m.qcCount : null,
      totalCost: m.cost,
    }))
    .sort((a, b) => b.renders - a.renders);

  const perProject: InsightsProjectStat[] = [...projectMap.entries()]
    .map(([projectId, p]) => ({
      projectId,
      title: p.title,
      renders: p.renders,
      avgQc: p.qcCount > 0 ? p.qcSum / p.qcCount : null,
      totalCost: p.cost,
    }))
    .sort((a, b) => b.totalCost - a.totalCost);

  const daily: InsightsDailyPoint[] = [...dailyMap.entries()]
    .map(([date, d]) => ({ date, renders: d.renders, cost: d.cost }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const res: InsightsResponse = {
    rangeDays,
    totals: {
      renders: current.length,
      totalCost,
      avgQc: qcCount > 0 ? qcSum / qcCount : null,
      passRate: qcCount > 0 ? passCount / qcCount : null,
      avgCostPerRender: current.length > 0 ? totalCost / current.length : 0,
    },
    previous: currentCutoff
      ? { renders: prior.length, totalCost: prior.reduce((s, r) => s + (r.cost_usd ?? 0), 0) }
      : null,
    models,
    perProject,
    daily,
    qcBuckets: [
      { label: "<50%", count: buckets.lo },
      { label: "50–69%", count: buckets.mid },
      { label: "70–84%", count: buckets.ok },
      { label: "85–100%", count: buckets.hi },
    ],
    resolutions,
  };

  return NextResponse.json(res);
}
