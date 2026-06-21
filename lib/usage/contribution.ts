// GitHub-style contribution grid for usage. Buckets render rows into a weeks × 7-days grid
// (columns = weeks, rows = Sun..Sat) with a 0..4 intensity level per day, plus month label
// positions. Pure + testable: takes the user's render rows, returns everything the heatmap
// needs to render.

import type { UsageRow } from "./aggregate";

export interface HeatCell {
  date: string;        // YYYY-MM-DD (UTC)
  renders: number;
  costUsd: number;
  level: 0 | 1 | 2 | 3 | 4;
  inRange: boolean;    // false = padding cell (before start / future)
}

export interface MonthLabel {
  weekIndex: number;   // column the month starts under
  label: string;       // "Jan", "Feb", …
}

export interface ContributionGrid {
  weeks: HeatCell[][];      // columns; each is 7 cells, Sun..Sat
  monthLabels: MonthLabel[];
  totalRenders: number;     // within the window
  totalCostUsd: number;
  maxRenders: number;       // busiest day in the window
  days: number;             // window length in days
}

const DAY_MS = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** GitHub-like 5-step intensity, relative to the busiest day. */
export function levelFor(renders: number, max: number): HeatCell["level"] {
  if (renders <= 0 || max <= 0) return 0;
  const r = renders / max;
  if (r > 0.66) return 4;
  if (r > 0.33) return 3;
  if (r > 0.1) return 2;
  return 1;
}

/**
 * Build the grid for the last `weeks` weeks ending at `now` (UTC). The first column is
 * aligned to a Sunday so rows line up Sun..Sat like GitHub.
 */
export function buildContributionGrid(rows: UsageRow[], now: Date = new Date(), weeks = 53): ContributionGrid {
  // End at today (UTC midnight); the grid's last column is the current week.
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  // Start = the Sunday (weeks-1) weeks before the Sunday of the current week.
  const startSunday = new Date(end.getTime() - end.getUTCDay() * DAY_MS - (weeks - 1) * 7 * DAY_MS);

  // Roll rows into per-day buckets within [startSunday, end].
  const byDay = new Map<string, { renders: number; costUsd: number }>();
  let totalRenders = 0;
  let totalCostUsd = 0;
  let maxRenders = 0;
  for (const r of rows) {
    const t = Date.parse(r.created_at);
    if (!Number.isFinite(t) || t < startSunday.getTime() || t > end.getTime() + DAY_MS - 1) continue;
    const key = r.created_at.slice(0, 10);
    const d = byDay.get(key) ?? { renders: 0, costUsd: 0 };
    d.renders += 1;
    d.costUsd += Number(r.cost_usd ?? 0);
    byDay.set(key, d);
    totalRenders += 1;
    totalCostUsd += Number(r.cost_usd ?? 0);
    if (d.renders > maxRenders) maxRenders = d.renders;
  }

  const round = (n: number) => Math.round(n * 10000) / 10000;
  const weeksOut: HeatCell[][] = [];
  const monthLabels: MonthLabel[] = [];
  let lastMonth = -1;

  for (let w = 0; w < weeks; w++) {
    const col: HeatCell[] = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(startSunday.getTime() + (w * 7 + d) * DAY_MS);
      const key = dayKey(date);
      const future = date.getTime() > end.getTime();
      const bucket = byDay.get(key);
      const renders = bucket?.renders ?? 0;
      col.push({
        date: key,
        renders,
        costUsd: round(bucket?.costUsd ?? 0),
        level: future ? 0 : levelFor(renders, maxRenders),
        inRange: !future,
      });
      // Month label: tag the column where a new month first appears on its top (Sunday) row.
      if (d === 0 && !future) {
        const m = date.getUTCMonth();
        if (m !== lastMonth) {
          monthLabels.push({ weekIndex: w, label: MONTHS[m] });
          lastMonth = m;
        }
      }
    }
    weeksOut.push(col);
  }

  return {
    weeks: weeksOut,
    monthLabels,
    totalRenders,
    totalCostUsd: round(totalCostUsd),
    maxRenders,
    days: weeks * 7,
  };
}
