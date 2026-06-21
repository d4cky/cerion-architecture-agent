"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import type { HeatCell, YearGrid } from "@/lib/usage/contribution";

// GitHub-contribution-style usage board. Columns = weeks, rows = Sun..Sat. Colour intensity
// scales with renders per day; the tooltip shows renders + spend for the hovered day.
// One board per calendar year, switchable via the year rail on the right (newest first).
const CELL = 12; // px
const GAP = 3;
const PITCH = CELL + GAP;
const LABEL_W = 30;

const LEVEL_BG = [
  "bg-neutral-100 dark:bg-neutral-800/70",
  "bg-cerion-accent/30",
  "bg-cerion-accent/55",
  "bg-cerion-accent/80",
  "bg-cerion-accent",
];
const WEEKDAYS = ["", "Mon", "", "Wed", "", "Fri", ""];

function fmtDate(iso: string): string {
  return new Date(iso + "T00:00:00Z").toLocaleDateString(undefined, {
    weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
}

export default function UsageHeatmap({ grids }: { grids: YearGrid[] }) {
  const [tip, setTip] = useState<{ left: number; top: number; cell: HeatCell } | null>(null);
  const [year, setYear] = useState(grids[0]?.year ?? new Date().getUTCFullYear());
  const grid = grids.find((g) => g.year === year) ?? grids[0];
  const usd = (n: number) => `$${n.toFixed(2)}`;

  if (!grid) return null;
  const contentW = LABEL_W + grid.weeks.length * PITCH;

  function show(e: React.MouseEvent, cell: HeatCell) {
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ left: r.left + r.width / 2, top: r.top, cell });
  }

  return (
    <div className="flex gap-4">
      <div className="min-w-0 flex-1">
        <div className="overflow-x-auto pb-1">
          <div className="mx-auto" style={{ width: contentW }}>
            {/* Month labels */}
            <div className="relative mb-1 h-3.5" style={{ marginLeft: LABEL_W }}>
              {grid.monthLabels.map((m) => (
                <span key={`${m.label}-${m.weekIndex}`} className="absolute top-0 text-[10px] text-neutral-400" style={{ left: m.weekIndex * PITCH }}>
                  {m.label}
                </span>
              ))}
            </div>

            <div className="flex">
              {/* Weekday labels */}
              <div className="flex flex-col" style={{ width: LABEL_W, gap: GAP }}>
                {WEEKDAYS.map((w, i) => (
                  <span key={i} className="text-[9px] leading-none text-neutral-400" style={{ height: CELL, lineHeight: `${CELL}px` }}>{w}</span>
                ))}
              </div>

              {/* Weeks */}
              <div className="flex" style={{ gap: GAP }}>
                {grid.weeks.map((col, wi) => (
                  <div key={wi} className="flex flex-col" style={{ gap: GAP }}>
                    {col.map((cell, di) =>
                      cell.inRange ? (
                        <button
                          key={di}
                          type="button"
                          aria-label={`${cell.date}: ${cell.renders} renders, ${usd(cell.costUsd)}`}
                          onMouseEnter={(e) => show(e, cell)}
                          onMouseLeave={() => setTip(null)}
                          onFocus={(e) => show(e as unknown as React.MouseEvent, cell)}
                          onBlur={() => setTip(null)}
                          className={`rounded-[3px] ring-1 ring-inset ring-black/5 transition-transform hover:scale-125 dark:ring-white/5 ${LEVEL_BG[cell.level]}`}
                          style={{ width: CELL, height: CELL }}
                        />
                      ) : (
                        // Unused day (before sign-up / future): a faint placeholder box so the
                        // grid reads as a full board, but inert — no colour, hover or tooltip.
                        <span
                          key={di}
                          aria-hidden
                          className="rounded-[3px] bg-neutral-100/60 ring-1 ring-inset ring-black/[0.03] dark:bg-neutral-800/30 dark:ring-white/[0.03]"
                          style={{ width: CELL, height: CELL }}
                        />
                      ),
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Legend */}
        <div className="mt-2 flex items-center justify-between text-[10px] text-neutral-400">
          <span>
            {grid.totalRenders.toLocaleString()} render{grid.totalRenders === 1 ? "" : "s"} · {usd(grid.totalCostUsd)}
            {grid.activeDays > 0 && <> · active {grid.activeDays} day{grid.activeDays === 1 ? "" : "s"}</>} in {grid.year}
          </span>
          <span className="flex items-center gap-1">
            Less
            {LEVEL_BG.map((bg, i) => (
              <span key={i} className={`rounded-[3px] ${bg}`} style={{ width: CELL, height: CELL }} />
            ))}
            More
          </span>
        </div>
      </div>

      {/* Year rail — only when there's more than one year to show */}
      {grids.length > 1 && (
        <div className="flex shrink-0 flex-col gap-1">
          {grids.map((g) => (
            <button
              key={g.year}
              type="button"
              onClick={() => setYear(g.year)}
              className={`rounded-md px-3 py-1 text-left text-xs font-medium transition-colors ${
                g.year === year
                  ? "bg-cerion-accent text-white"
                  : "text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
              }`}
            >
              {g.year}
            </button>
          ))}
        </div>
      )}

      {/* Floating tooltip (portaled so it's never clipped by the scroll container) */}
      {typeof document !== "undefined" && tip && createPortal(
        <div
          className="pointer-events-none fixed z-[60] -translate-x-1/2 -translate-y-[calc(100%+8px)] whitespace-nowrap rounded-lg bg-cerion-ink px-2.5 py-1.5 text-white shadow-lg ring-1 ring-black/10"
          style={{ left: tip.left, top: tip.top }}
        >
          <p className="text-[9px] font-medium uppercase tracking-wide text-white/55">{fmtDate(tip.cell.date)}</p>
          <p className="mt-0.5 text-xs font-semibold tabular-nums">
            {tip.cell.renders} render{tip.cell.renders === 1 ? "" : "s"}
            <span className="mx-1 text-white/30">·</span>
            <span className="text-cerion-accent">{usd(tip.cell.costUsd)}</span>
          </p>
        </div>,
        document.body,
      )}
    </div>
  );
}
