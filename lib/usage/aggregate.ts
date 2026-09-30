// Account-level usage metering. Pure + testable: takes the user's render rows and
// rolls them into the totals the account "Usage" panel and /api/usage report.
import { versionCredits } from "@/lib/engine/models/registry";

export interface UsageRow {
  model_used: string | null;
  created_at: string;
  resolution: string | null;
}

export interface UsageModelStat {
  model: string;
  renders: number;
  credits: number;
}

export interface UsageDailyPoint {
  date: string; // YYYY-MM-DD (UTC)
  renders: number;
  credits: number;
}

export interface UsageSummary {
  totalRenders: number;
  totalCredits: number;
  monthRenders: number; // current calendar month (UTC)
  monthCredits: number;
  last30Renders: number;
  last30Credits: number;
  draftRenders: number;
  finalRenders: number;
  models: UsageModelStat[]; // desc by cost
  daily: UsageDailyPoint[]; // last 30 days, oldest first, gap-filled
}

const DAY_MS = 86_400_000;

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

export function aggregateUsage(rows: UsageRow[], now: Date = new Date()): UsageSummary {
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const last30Start = now.getTime() - 30 * DAY_MS;

  let totalRenders = 0;
  let totalCredits = 0;
  let monthRenders = 0;
  let monthCredits = 0;
  let last30Renders = 0;
  let last30Credits = 0;
  let draftRenders = 0;
  let finalRenders = 0;

  const byModel = new Map<string, UsageModelStat>();
  const byDay = new Map<string, UsageDailyPoint>();

  for (const r of rows) {
    const cost = versionCredits(r.model_used);
    const t = Date.parse(r.created_at);
    totalRenders += 1;
    totalCredits += cost;

    if (r.resolution === "final") finalRenders += 1;
    else draftRenders += 1;

    if (Number.isFinite(t)) {
      if (t >= monthStart) {
        monthRenders += 1;
        monthCredits += cost;
      }
      if (t >= last30Start) {
        last30Renders += 1;
        last30Credits += cost;
        const key = dayKey(r.created_at);
        const d = byDay.get(key) ?? { date: key, renders: 0, credits: 0 };
        d.renders += 1;
        d.credits += cost;
        byDay.set(key, d);
      }
    }

    const model = r.model_used ?? "unknown";
    const m = byModel.get(model) ?? { model, renders: 0, credits: 0 };
    m.renders += 1;
    m.credits += cost;
    byModel.set(model, m);
  }

  // Gap-fill the last 30 days so the series is continuous for charting.
  const daily: UsageDailyPoint[] = [];
  for (let i = 29; i >= 0; i--) {
    const key = new Date(now.getTime() - i * DAY_MS).toISOString().slice(0, 10);
    daily.push(byDay.get(key) ?? { date: key, renders: 0, credits: 0 });
  }

  const round = (n: number) => Math.round(n * 10000) / 10000;
  return {
    totalRenders,
    totalCredits: round(totalCredits),
    monthRenders,
    monthCredits: round(monthCredits),
    last30Renders,
    last30Credits: round(last30Credits),
    draftRenders,
    finalRenders,
    models: [...byModel.values()]
      .map((m) => ({ ...m, credits: round(m.credits) }))
      .sort((a, b) => b.credits - a.credits || b.renders - a.renders),
    daily: daily.map((d) => ({ ...d, credits: round(d.credits) })),
  };
}
