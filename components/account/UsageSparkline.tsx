"use client";

import { useState } from "react";
import type { UsageDailyPoint } from "@/lib/usage/aggregate";

/**
 * 30-day usage bars with a big floating tooltip that hovers above the chart (instead of
 * the tiny native title). Anchored to the hovered bar and nudged inward at the edges so
 * it never overflows the card.
 */
export default function UsageSparkline({ daily }: { daily: UsageDailyPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const peak = Math.max(1, ...daily.map((d) => d.renders));
  const usd = (n: number) => `$${n.toFixed(2)}`;

  const active = hover !== null ? daily[hover] : null;
  const pct = hover !== null ? (hover + 0.5) / daily.length : 0.5;
  // Shift the tooltip's own width so edge bars don't push it off-card.
  const txPct = pct < 0.15 ? -8 : pct > 0.85 ? -92 : -50;

  return (
    <div className="relative pt-9">
      {active && (
        <div
          className="pointer-events-none absolute top-0 z-10"
          style={{ left: `${pct * 100}%`, transform: `translateX(${txPct}%)` }}
        >
          <div className="animate-fade-scale-in whitespace-nowrap rounded-lg bg-cerion-ink px-2.5 py-1.5 text-white shadow-lg ring-1 ring-black/10">
            <p className="text-[9px] font-medium uppercase tracking-wide text-white/55">{active.date}</p>
            <p className="mt-0.5 text-xs font-semibold tabular-nums">
              {active.renders} render{active.renders === 1 ? "" : "s"}
              <span className="mx-1 text-white/30">·</span>
              <span className="text-cerion-accent">{usd(active.costUsd)}</span>
            </p>
          </div>
        </div>
      )}

      <div className="flex h-16 items-end gap-[3px]">
        {daily.map((d, i) => (
          <button
            key={d.date}
            type="button"
            aria-label={`${d.date}: ${d.renders} renders, ${usd(d.costUsd)}`}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover((h) => (h === i ? null : h))}
            onFocus={() => setHover(i)}
            onBlur={() => setHover((h) => (h === i ? null : h))}
            className={`flex-1 rounded-sm transition-colors ${hover === i ? "bg-cerion-accent" : "bg-cerion-accent/80 hover:bg-cerion-accent"}`}
            style={{ height: `${Math.max(4, (d.renders / peak) * 100)}%` }}
          />
        ))}
      </div>
    </div>
  );
}
