"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useUsageStatus } from "@/hooks/useUsageStatus";
import { formatCredits, formatRefill, formatReset, usageCopy, type UsageStatus } from "@/lib/usage/status";
import { UsageBricks, remainingFraction } from "@/components/usage/UsageBricks";
import { UsageLimitNotice } from "@/components/usage/UsageLimitNotice";

function pillLabel(s: UsageStatus): string {
  switch (s.state) {
    case "uncapped":
      return "Unlimited";
    case "global_paused":
      return "Paused for all";
    case "exhausted":
      return "Used up today";
    default:
      return `${(s.credits.remaining ?? 0).toLocaleString("en-US")} credits`;
  }
}

function pillTone(s: UsageStatus): string {
  if (s.state === "exhausted" || s.state === "global_paused")
    return "border-red-200 text-red-700 dark:border-red-900/70 dark:text-red-400";
  if (s.state === "low") return "border-amber-300 text-amber-800 dark:border-amber-800 dark:text-amber-300";
  return "border-neutral-200 text-neutral-700 dark:border-neutral-700 dark:text-neutral-200";
}

/**
 * Header usage meter, present on every app page. Reads the shared usage query (server-computed
 * from the ledger); opens a panel with the full picture in credits: plan, what's left, what one
 * render takes, included tool runs, when it refills, and the next action when something blocks.
 */
export function UsageMeter() {
  const { data, isLoading, isError, refetch } = useUsageStatus();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (isLoading) {
    return <span className="hidden h-8 w-28 animate-pulse rounded-full bg-neutral-200/70 sm:inline-block dark:bg-neutral-800" aria-hidden />;
  }
  if (isError || !data) {
    return (
      <button
        type="button"
        onClick={() => void refetch()}
        className="hidden rounded-full border border-neutral-200 px-3 py-1.5 text-xs text-neutral-500 sm:inline-flex dark:border-neutral-700"
        title="Usage couldn't be loaded — click to retry"
      >
        Usage unavailable
      </button>
    );
  }

  const copy = usageCopy(data);
  const blocked = data.state === "exhausted" || data.state === "global_paused";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Usage today: ${copy.headline}`}
        className={`flex h-9 items-center gap-2 rounded-full border bg-white/70 px-3 text-xs font-medium tabular-nums transition-colors hover:bg-white dark:bg-neutral-900/70 dark:hover:bg-neutral-900 ${pillTone(data)}`}
      >
        <UsageBricks remainingFraction={remainingFraction(data)} state={data.state} count={8} />
        <span className="hidden sm:inline">{pillLabel(data)}</span>
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] animate-fade-scale-in overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
          <div className="border-b border-neutral-100 px-4 py-3 dark:border-neutral-800">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-400">
                {data.credits.period === "once" ? "Free trial" : data.credits.period === "day" ? "Today" : "This month"}
              </span>
              <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                {data.planLabel} plan
              </span>
            </div>
            <p className="mt-2 font-display text-2xl leading-none text-cerion-ink tabular-nums dark:text-neutral-100">
              {(data.credits.limit === null ? data.credits.used : (data.credits.remaining ?? 0)).toLocaleString("en-US")}
              <span className="ml-1.5 font-sans text-xs font-normal text-neutral-500">
                {data.credits.limit === null ? "credits used" : `credits left of ${data.credits.limit.toLocaleString("en-US")}`}
              </span>
            </p>
            <UsageBricks remainingFraction={remainingFraction(data)} state={data.state} count={20} className="mt-3" />
          </div>

          <dl className="space-y-1.5 px-4 py-3 text-xs">
            <div className="flex justify-between">
              <dt className="text-neutral-500">Used</dt>
              <dd className="font-medium tabular-nums text-neutral-800 dark:text-neutral-100">{formatCredits(data.credits.used)}</dd>
            </div>
            {data.rendersLeft !== null && (
              <div className="flex justify-between">
                <dt className="text-neutral-500">Draft renders left</dt>
                <dd className="font-medium tabular-nums text-neutral-800 dark:text-neutral-100">≈ {data.rendersLeft}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-neutral-500">One draft render</dt>
              <dd className="font-medium tabular-nums text-neutral-800 dark:text-neutral-100">{formatCredits(data.cheapestRunCredits)}</dd>
            </div>
            {data.included.limit !== 0 && (
              <div className="flex justify-between">
                <dt className="text-neutral-500" title="Structural Lines, Structural Depth, Surgical Fill and 4K Enhance — no credits while these last">
                  Included tool runs today
                </dt>
                <dd className="font-medium tabular-nums text-neutral-800 dark:text-neutral-100">
                  {data.included.remaining === null ? "Unlimited" : `${data.included.remaining} of ${data.included.limit}`}
                </dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-neutral-500">{data.credits.period === "once" ? "Refills" : "Next refill"}</dt>
              <dd className="font-medium text-neutral-800 dark:text-neutral-100">
                {data.credits.period === "once" ? "One-off trial credits" : (formatRefill(data.credits) ?? formatReset(data.dayResetsAt))}
              </dd>
            </div>
          </dl>

          {blocked && (
            <div className="px-3 pb-3">
              <UsageLimitNotice status={data} compact />
            </div>
          )}

          <div className="border-t border-neutral-100 px-4 py-2.5 dark:border-neutral-800">
            <Link
              href="/account#usage"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-cerion-accent hover:underline"
            >
              Usage & plan →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
