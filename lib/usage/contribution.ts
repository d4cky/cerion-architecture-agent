// GitHub-style contribution grid for usage. Buckets render rows into a weeks × 7-days grid
// (columns = weeks, rows = Sun..Sat) with a 0..4 intensity level per day, plus month label
// positions. Pure + testable: takes the user's render rows, returns everything the heatmap
// needs to render.
import { versionCredits } from "@/lib/engine/models/registry";

import type { UsageRow } from "./aggregate";

export interface HeatCell {
  date: string;        // YYYY-MM-DD (UTC)
  renders: number;
  credits: number;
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
  totalCredits: number;
  maxRenders: number;       // busiest day in the window
  days: number;             // window length in days
}

export interface YearGrid extends ContributionGrid {
  year: number;
  activeDays: number;       // in-range days that actually had renders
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
  const byDay = new Map<string, { renders: number; credits: number }>();
  let totalRenders = 0;
  let totalCredits = 0;
  let maxRenders = 0;
  for (const r of rows) {
    const t = Date.parse(r.created_at);
    if (!Number.isFinite(t) || t < startSunday.getTime() || t > end.getTime() + DAY_MS - 1) continue;
    const key = r.created_at.slice(0, 10);
    const d = byDay.get(key) ?? { renders: 0, credits: 0 };
    d.renders += 1;
    d.credits += versionCredits(r.model_used);
    byDay.set(key, d);
    totalRenders += 1;
    totalCredits += versionCredits(r.model_used);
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
        credits: round(bucket?.credits ?? 0),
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
    totalCredits: round(totalCredits),
    maxRenders,
    days: weeks * 7,
  };
}

function midnightUTC(d: Date): number {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/**
 * Calendar years to offer in the picker, newest first: from the year the account was
 * created through the current year. Without a signup date, just the current year.
 */
export function availableYears(signup?: Date, now: Date = new Date()): number[] {
  const endY = now.getUTCFullYear();
  const startY = signup ? signup.getUTCFullYear() : endY;
  const out: number[] = [];
  for (let y = endY; y >= Math.min(startY, endY); y--) out.push(y);
  return out;
}

/**
 * Build a single calendar-year board (Jan..Dec), GitHub-style. Days outside the account's
 * real lifetime — before signup, or in the future — are rendered as inert padding cells
 * (inRange:false) so we never imply activity on days the account didn't exist.
 */
export function buildYearGrid(
  rows: UsageRow[],
  year: number,
  opts: { signup?: Date; now?: Date } = {},
): YearGrid {
  const now = opts.now ?? new Date();
  const todayMid = midnightUTC(now);
  const jan1 = Date.UTC(year, 0, 1);
  const dec31 = Date.UTC(year, 11, 31);

  // The window of real, countable days for this year: clamped to [signup, today].
  const signupMid = opts.signup ? midnightUTC(opts.signup) : -Infinity;
  const rangeStart = Math.max(jan1, signupMid);
  const rangeEnd = Math.min(dec31, todayMid);

  // The signup year starts at the account's creation month (no dead Jan..signup run); every
  // other year is a full Jan..Dec board. The board always extends to Dec 31 so the remaining
  // "unused" days of the current year still show as faint empty boxes (GitHub-style).
  const boardStart =
    opts.signup && opts.signup.getUTCFullYear() === year
      ? Date.UTC(year, opts.signup.getUTCMonth(), 1)
      : jan1;

  // Columns span the Sunday on/before the board start through the Saturday on/after Dec 31.
  const firstSunday = boardStart - new Date(boardStart).getUTCDay() * DAY_MS;
  const lastSaturday = dec31 + (6 - new Date(dec31).getUTCDay()) * DAY_MS;
  const weeks = Math.round((lastSaturday - firstSunday) / (7 * DAY_MS)) + 1;

  // Bucket rows landing within the real window (inclusive of the whole end day).
  const countEnd = rangeEnd + DAY_MS - 1;
  const byDay = new Map<string, { renders: number; credits: number }>();
  let totalRenders = 0;
  let totalCredits = 0;
  let maxRenders = 0;
  for (const r of rows) {
    const t = Date.parse(r.created_at);
    if (!Number.isFinite(t) || t < rangeStart || t > countEnd) continue;
    const key = r.created_at.slice(0, 10);
    const d = byDay.get(key) ?? { renders: 0, credits: 0 };
    d.renders += 1;
    d.credits += versionCredits(r.model_used);
    byDay.set(key, d);
    totalRenders += 1;
    totalCredits += versionCredits(r.model_used);
    if (d.renders > maxRenders) maxRenders = d.renders;
  }

  const round = (n: number) => Math.round(n * 10000) / 10000;
  const weeksOut: HeatCell[][] = [];
  const monthLabels: MonthLabel[] = [];
  let lastMonth = -1;
  let activeDays = 0;

  for (let w = 0; w < weeks; w++) {
    const col: HeatCell[] = [];
    for (let d = 0; d < 7; d++) {
      const dateMs = firstSunday + (w * 7 + d) * DAY_MS;
      const date = new Date(dateMs);
      const key = dayKey(date);
      const inRange = dateMs >= rangeStart && dateMs <= rangeEnd;
      const bucket = inRange ? byDay.get(key) : undefined;
      const renders = bucket?.renders ?? 0;
      if (renders > 0) activeDays += 1;
      col.push({
        date: key,
        renders,
        credits: round(bucket?.credits ?? 0),
        level: inRange ? levelFor(renders, maxRenders) : 0,
        inRange,
      });
      // Tag a month under the first column whose Sunday lands in that month (within the board).
      if (d === 0 && dateMs >= boardStart && dateMs <= dec31) {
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
    totalCredits: round(totalCredits),
    maxRenders,
    days: weeks * 7,
    year,
    activeDays,
  };
}
