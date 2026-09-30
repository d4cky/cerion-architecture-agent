"use client";

import { useEffect, useState } from "react";
import { runsPerDay } from "@/lib/landing/lab";

/**
 * What a day's budget buys: pick a plan, a model and how many models each run compares. Prices and
 * plan budgets come from the product's own configuration (passed in by the server component).
 */
export interface PlannerPlan {
  label: string;
  dailyCapUsd: number | null;
}
export interface PlannerModel {
  label: string;
  costUsd: number;
}

const usd = (n: number) => `$${n.toFixed(2)}`;

export function BudgetPlanner({ plans, models }: { plans: PlannerPlan[]; models: PlannerModel[] }) {
  const capped = plans.filter((p) => p.dailyCapUsd !== null);
  const [plan, setPlan] = useState(Math.max(0, capped.length - 1));
  const [model, setModel] = useState(0);
  const [width, setWidth] = useState(1);
  const [reset, setReset] = useState<string | null>(null);

  useEffect(() => {
    // The next UTC midnight, in the visitor's own time — only knowable in the browser.
    const d = new Date();
    d.setUTCHours(24, 0, 0, 0);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- locale/time zone are browser-only
    setReset(d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
  }, []);

  if (capped.length === 0 || models.length === 0) return null;
  const p = capped[Math.min(plan, capped.length - 1)];
  const m = models[Math.min(model, models.length - 1)];
  const runs = runsPerDay(p.dailyCapUsd, m.costUsd, width) ?? 0;
  const perRun = m.costUsd * width;
  const bricks = Math.min(runs, 48);

  return (
    <div className="flex h-full flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Plan">
        {capped.map((c, i) => (
          <button
            key={c.label}
            type="button"
            role="radio"
            aria-checked={i === plan}
            onClick={() => setPlan(i)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium ${i === plan ? "bg-cerion-paper text-cerion-stage" : "bg-white/[0.05] text-white/60 hover:text-white"}`}
          >
            {c.label} · {usd(c.dailyCapUsd ?? 0)}/day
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
            {mm.label} <span className="tabular-nums text-white/45">{usd(mm.costUsd)}</span>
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
          <span className="text-sm text-white/60">runs a day at {usd(perRun)} each</span>
        </p>
        <div className="mt-3 flex flex-wrap gap-[3px]" aria-hidden>
          {Array.from({ length: bricks }, (_, i) => (
            <span key={i} className="h-2.5 w-3.5 rounded-[1px] bg-cerion-paper/85" />
          ))}
          {runs > bricks && <span className="ml-1 text-[10px] text-white/45">+{runs - bricks}</span>}
        </div>
        <p className="mt-3 text-[11px] text-white/45">Checked before each run, never after. Resets at midnight UTC{reset ? ` — ${reset} your time` : ""}.</p>
      </div>
    </div>
  );
}
