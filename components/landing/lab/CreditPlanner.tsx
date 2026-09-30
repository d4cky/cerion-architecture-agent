"use client";

import { useState } from "react";
import { runsFor } from "@/lib/landing/lab";

/**
 * What a plan's credits buy: pick a plan, a model and how many models each run compares. Credit
 * prices and plan grants come from the product's own configuration (passed in by the server
 * component).
 */
export interface PlannerPlan {
  label: string;
  /** null = unlimited. */
  credits: number | null;
  creditPeriod: "month" | "once";
}
export interface PlannerModel {
  label: string;
  credits: number;
}

export function CreditPlanner({ plans, models }: { plans: PlannerPlan[]; models: PlannerModel[] }) {
  const limited = plans.filter((p) => p.credits !== null);
  const [plan, setPlan] = useState(Math.max(0, limited.length - 1));
  const [model, setModel] = useState(0);
  const [width, setWidth] = useState(1);

  if (limited.length === 0 || models.length === 0) return null;
  const p = limited[Math.min(plan, limited.length - 1)];
  const m = models[Math.min(model, models.length - 1)];
  const runs = runsFor(p.credits, m.credits, width) ?? 0;
  const perRun = m.credits * width;
  const bricks = Math.min(runs, 48);

  return (
    <div className="flex h-full flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Plan">
        {limited.map((c, i) => (
          <button
            key={c.label}
            type="button"
            role="radio"
            aria-checked={i === plan}
            onClick={() => setPlan(i)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium ${i === plan ? "bg-cerion-paper text-cerion-stage" : "bg-white/[0.05] text-white/60 hover:text-white"}`}
          >
            {c.label} · {(c.credits ?? 0).toLocaleString("en-US")}
            {c.creditPeriod === "once" ? " to start" : "/month"}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Model">
        {models.map((mm, i) => (
          <button
            key={mm.label}
            type="button"
            role="radio"
            aria-checked={i === model}
            onClick={() => setModel(i)}
            className={`rounded-md px-2.5 py-1 text-xs ${i === model ? "bg-white/15 text-white ring-1 ring-white/25" : "bg-white/[0.04] text-white/55 hover:text-white"}`}
          >
            {mm.label} <span className="tabular-nums text-white/45">{mm.credits} cr</span>
          </button>
        ))}
      </div>
      <label className="flex items-center gap-3 text-xs text-white/60">
        <span className="shrink-0">Compare</span>
        <input
          type="range"
          min={1}
          max={3}
          step={1}
          value={width}
          onChange={(e) => setWidth(Number(e.target.value))}
          className="h-1 w-full cursor-pointer accent-cerion-accent"
          aria-label="Models per run"
        />
        <span className="w-16 shrink-0 text-right tabular-nums text-white/80">
          {width} model{width > 1 ? "s" : ""}
        </span>
      </label>

      <div className="mt-auto">
        <p className="flex items-baseline gap-2">
          <span className="font-display text-5xl leading-none text-cerion-paper tabular-nums">{runs}</span>
          <span className="text-sm text-white/60">
            runs {p.creditPeriod === "once" ? "to start" : "a month"} at {perRun} credits each
          </span>
        </p>
        <div className="mt-3 flex flex-wrap gap-[3px]" aria-hidden>
          {Array.from({ length: bricks }, (_, i) => (
            <span key={i} className="h-2.5 w-3.5 rounded-[1px] bg-cerion-paper/85" />
          ))}
          {runs > bricks && <span className="ml-1 text-[10px] text-white/45">+{runs - bricks}</span>}
        </div>
        <p className="mt-3 text-[11px] text-white/45">
          Checked before each run, never after. Precision tools on Studio don&apos;t use credits while the day&apos;s included runs last.
        </p>
      </div>
    </div>
  );
}
