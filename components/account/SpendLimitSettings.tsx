"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { USAGE_QUERY_KEY } from "@/hooks/useUsageStatus";
import { formatUsd, type UsageStatus } from "@/lib/usage/status";

interface LimitResponse {
  selfCapUsd: number | null;
  tierCapUsd: number | null;
  capUsd: number | null;
  status: UsageStatus;
}

/**
 * Personal daily limit. It can only LOWER the plan's ceiling — the server refuses anything higher
 * (it used to accept $1000 and report it saved while generation stopped at $0.50). $0 pauses all
 * spending; "Use plan limit" clears the personal limit. The engine gateway enforces the same number.
 */
export default function SpendLimitSettings({ initial }: { initial: UsageStatus }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState(initial);
  const [value, setValue] = useState((initial.selfCapUsd ?? initial.tierCapUsd ?? 0).toFixed(2));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const ceiling = status.tierCapUsd; // null = plan has no ceiling
  const custom = status.selfCapUsd !== null;
  const parsed = Number(value);
  const inRange = Number.isFinite(parsed) && parsed >= 0 && parsed <= (ceiling ?? 1000);
  const current = status.selfCapUsd ?? ceiling;
  const dirty = inRange && (current === null || Math.round(parsed * 100) !== Math.round(current * 100));

  async function save(next: number | null) {
    setBusy(true);
    setError(null);
    setSavedNote(null);
    try {
      const res = await fetch("/api/limits", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dailyCap: next }),
      });
      const body = (await res.json().catch(() => ({}))) as Partial<LimitResponse> & { error?: string; tierCapUsd?: number };
      if (!res.ok || !body.status) {
        setError(
          body.error === "above_plan_limit" && typeof body.tierCapUsd === "number"
            ? `Your plan allows up to ${formatUsd(body.tierCapUsd)} per day.`
            : "Couldn't save the limit. Try again.",
        );
        return;
      }
      setStatus(body.status);
      setValue((body.status.selfCapUsd ?? body.status.tierCapUsd ?? 0).toFixed(2));
      // Every usage surface (header meter, studio) reads this query — update it in place.
      queryClient.setQueryData(USAGE_QUERY_KEY, body.status);
      setSavedNote(
        body.status.selfCapUsd === null
          ? "Using your plan's limit."
          : body.status.selfCapUsd === 0
            ? "Spending paused. Generation is off until you raise this."
            : `Saved — your limit is ${formatUsd(body.status.selfCapUsd)} per day.`,
      );
    } finally {
      setBusy(false);
    }
  }

  if (ceiling === null && !custom && status.tier === "admin") {
    return (
      <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 text-sm text-neutral-600 dark:border-neutral-800 dark:bg-neutral-950/40 dark:text-neutral-300">
        No daily limit on this plan. You can still set a personal one below.
        <LimitForm {...{ value, setValue, inRange, dirty, busy, save, parsed, max: 1000 }} />
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 dark:border-neutral-800 dark:bg-neutral-950/40">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-neutral-700 dark:text-neutral-200">Daily spend limit</p>
          <p className="mt-0.5 text-xs text-neutral-500">
            {ceiling === null ? "Your plan has no daily limit." : `Your ${status.planLabel} plan allows up to ${formatUsd(ceiling)} per day.`}{" "}
            Set a lower personal limit, or <span className="font-medium">$0</span> to pause.
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
            custom ? "bg-cerion-accent/10 text-cerion-accent" : "bg-neutral-200 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400"
          }`}
        >
          {custom ? "Personal" : "Plan limit"}
        </span>
      </div>

      <LimitForm {...{ value, setValue, inRange, dirty, busy, save, parsed, max: ceiling ?? 1000 }} />

      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
        {custom && (
          <button
            type="button"
            disabled={busy}
            onClick={() => save(null)}
            className="font-medium text-neutral-500 transition-colors hover:text-neutral-800 disabled:opacity-40 dark:hover:text-neutral-200"
          >
            Use plan limit{ceiling !== null ? ` (${formatUsd(ceiling)})` : ""}
          </button>
        )}
      </div>

      {!inRange && (
        <p className="mt-2 text-xs text-red-600">Enter an amount between $0 and {formatUsd(ceiling ?? 1000)}.</p>
      )}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      {savedNote && !dirty && !error && <p className="mt-2 text-xs text-emerald-600">{savedNote}</p>}
    </div>
  );
}

function LimitForm({
  value,
  setValue,
  inRange,
  dirty,
  busy,
  save,
  parsed,
  max,
}: {
  value: string;
  setValue: (v: string) => void;
  inRange: boolean;
  dirty: boolean;
  busy: boolean;
  save: (next: number | null) => Promise<void>;
  parsed: number;
  max: number;
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 focus-within:border-cerion-accent focus-within:ring-1 focus-within:ring-cerion-accent/30 dark:border-neutral-700 dark:bg-neutral-900">
        <span className="text-sm text-neutral-400">$</span>
        <input
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ""))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && inRange && dirty) void save(parsed);
          }}
          aria-label={`Daily spend limit in dollars, up to ${max}`}
          className="w-20 appearance-none border-0 bg-transparent px-0 py-2 text-sm tabular-nums text-neutral-900 outline-none placeholder:text-neutral-400 dark:text-neutral-100"
        />
        <span className="shrink-0 text-xs text-neutral-400">/ day</span>
      </label>
      <button
        type="button"
        disabled={!dirty || busy}
        onClick={() => save(parsed)}
        className="rounded-lg bg-cerion-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cerion-accent-dark active:scale-[0.98] disabled:opacity-40"
      >
        {busy ? "Saving…" : "Save limit"}
      </button>
    </div>
  );
}
