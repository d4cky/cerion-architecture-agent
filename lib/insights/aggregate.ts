import { shortModelName } from "@/lib/ui/modelLabel";
import { versionCredits } from "@/lib/engine/models/registry";

export interface InsightsRow {
  model_used: string | null;
  qc_score: number | null;
  created_at: string;
  resolution: string | null;
  project_id: string;
  project_title: string;
}

export interface InsightsModelStat {
  modelId: string;
  label: string;
  renders: number;
  avgQc: number | null;
  passRate: number | null;
  totalCredits: number;
}

export interface InsightsProjectStat {
  projectId: string;
  title: string;
  renders: number;
  avgQc: number | null;
  totalCredits: number;
}

export interface InsightsDailyPoint {
  date: string;
  renders: number;
  credits: number;
}

export interface InsightsBucket {
  label: string;
  count: number;
}

export interface InsightsResponse {
  rangeDays: number | null;
  totals: {
    renders: number;
    totalCredits: number;
    avgQc: number | null;
    passRate: number | null;
    avgCreditsPerRender: number;
  };
  previous: { renders: number; totalCredits: number } | null;
  models: InsightsModelStat[];
  perProject: InsightsProjectStat[];
  daily: InsightsDailyPoint[];
  qcBuckets: InsightsBucket[];
  resolutions: { draft: number; final: number };
}

export const PASS_THRESHOLD = 0.7;

/**
 * Pure aggregation for Render Insights. `rows` may include the preceding window
 * when `rangeDays` is set; rows older than the current window become the
 * period-over-period comparison. `now` is injectable for deterministic tests.
 */
export function aggregateInsights(
  rows: InsightsRow[],
  rangeDays: number | null,
  now: number = Date.now(),
): InsightsResponse {
  const usable = rows.filter((r) => r.model_used);
  const currentCutoff = rangeDays ? now - rangeDays * 86_400_000 : null;
  const current = currentCutoff ? usable.filter((r) => new Date(r.created_at).getTime() >= currentCutoff) : usable;
  const prior = currentCutoff ? usable.filter((r) => new Date(r.created_at).getTime() < currentCutoff) : [];

  const modelMap = new Map<string, { renders: number; qcSum: number; qcCount: number; pass: number; cost: number }>();
  const projectMap = new Map<string, { title: string; renders: number; qcSum: number; qcCount: number; cost: number }>();
  const dailyMap = new Map<string, { renders: number; cost: number }>();
  const buckets = { lo: 0, mid: 0, ok: 0, hi: 0 };
  const resolutions = { draft: 0, final: 0 };

  let totalCredits = 0;
  let qcSum = 0;
  let qcCount = 0;
  let passCount = 0;

  for (const r of current) {
    const cost = versionCredits(r.model_used);
    totalCredits += cost;
    if (r.resolution === "final") resolutions.final += 1;
    else resolutions.draft += 1;

    const modelId = r.model_used ?? "unknown";
    const m = modelMap.get(modelId) ?? { renders: 0, qcSum: 0, qcCount: 0, pass: 0, cost: 0 };
    m.renders += 1;
    m.cost += cost;

    const p = projectMap.get(r.project_id) ?? { title: r.project_title, renders: 0, qcSum: 0, qcCount: 0, cost: 0 };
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
      totalCredits: m.cost,
    }))
    .sort((a, b) => b.renders - a.renders);

  const perProject: InsightsProjectStat[] = [...projectMap.entries()]
    .map(([projectId, p]) => ({
      projectId,
      title: p.title,
      renders: p.renders,
      avgQc: p.qcCount > 0 ? p.qcSum / p.qcCount : null,
      totalCredits: p.cost,
    }))
    .sort((a, b) => b.totalCredits - a.totalCredits);

  const daily: InsightsDailyPoint[] = [...dailyMap.entries()]
    .map(([date, d]) => ({ date, renders: d.renders, credits: d.cost }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    rangeDays,
    totals: {
      renders: current.length,
      totalCredits,
      avgQc: qcCount > 0 ? qcSum / qcCount : null,
      passRate: qcCount > 0 ? passCount / qcCount : null,
      avgCreditsPerRender: current.length > 0 ? totalCredits / current.length : 0,
    },
    previous: currentCutoff
      ? { renders: prior.length, totalCredits: prior.reduce((s, r) => s + versionCredits(r.model_used), 0) }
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
}
