import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { shortModelName } from "@/lib/ui/modelLabel";

export interface InsightsModelStat {
  modelId: string;
  label: string;
  renders: number;
  avgQc: number | null;
  totalCost: number;
}

export interface InsightsDailyPoint {
  date: string; // YYYY-MM-DD
  renders: number;
  cost: number;
}

export interface InsightsResponse {
  totals: {
    renders: number;
    totalCost: number;
    avgQc: number | null;
    passRate: number | null; // share of scored renders with qc_score >= 0.7
  };
  models: InsightsModelStat[];
  daily: InsightsDailyPoint[];
}

const PASS_THRESHOLD = 0.7;

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // RLS scopes render_versions to the user's own projects via the join.
  const { data, error } = await supabase
    .from("render_versions")
    .select("model_used, qc_score, cost_usd, created_at, status, projects!inner(user_id, deleted_at)")
    .eq("projects.user_id", user.id)
    .is("projects.deleted_at", null)
    .eq("status", "ready");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  type Row = {
    model_used: string | null;
    qc_score: number | null;
    cost_usd: number | null;
    created_at: string;
  };
  // Only count rows that represent an actual generation (have a model + cost).
  const rows = ((data ?? []) as unknown as Row[]).filter((r) => r.model_used);

  const modelMap = new Map<string, { renders: number; qcSum: number; qcCount: number; cost: number }>();
  const dailyMap = new Map<string, { renders: number; cost: number }>();

  let totalCost = 0;
  let qcSum = 0;
  let qcCount = 0;
  let passCount = 0;

  for (const r of rows) {
    const cost = r.cost_usd ?? 0;
    totalCost += cost;

    const modelId = r.model_used ?? "unknown";
    const m = modelMap.get(modelId) ?? { renders: 0, qcSum: 0, qcCount: 0, cost: 0 };
    m.renders += 1;
    m.cost += cost;
    if (r.qc_score != null) {
      m.qcSum += r.qc_score;
      m.qcCount += 1;
      qcSum += r.qc_score;
      qcCount += 1;
      if (r.qc_score >= PASS_THRESHOLD) passCount += 1;
    }
    modelMap.set(modelId, m);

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
      totalCost: m.cost,
    }))
    .sort((a, b) => b.renders - a.renders);

  const daily: InsightsDailyPoint[] = [...dailyMap.entries()]
    .map(([date, d]) => ({ date, renders: d.renders, cost: d.cost }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const res: InsightsResponse = {
    totals: {
      renders: rows.length,
      totalCost,
      avgQc: qcCount > 0 ? qcSum / qcCount : null,
      passRate: qcCount > 0 ? passCount / qcCount : null,
    },
    models,
    daily,
  };

  return NextResponse.json(res);
}
