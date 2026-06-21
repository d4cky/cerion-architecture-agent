"use client";

import { useState } from "react";

interface Props {
  initialCap: number;
  defaultCap: number;
  initialCustom: boolean;
}

/**
 * Daily spend-limit control. Persists to PUT /api/limits; the fal proxy enforces the same
 * cap on every generation. $0 pauses all spending.
 */
export default function SpendLimitSettings({ initialCap, defaultCap, initialCustom }: Props) {
  const [value, setValue] = useState(initialCap.toFixed(2));
  const [custom, setCustom] = useState(initialCustom);
  const [saved, setSaved] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = Number(value);
  const valid = Number.isFinite(parsed) && parsed >= 0 && parsed <= 1000;
  const dirty = valid && Math.round(parsed * 100) !== Math.round((saved ?? initialCap) * 100);

  async function save(next: number) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/limits", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dailyCap: next }),
      });
      if (!res.ok) { setError("Couldn't save the limit."); return; }
      const data = (await res.json()) as { dailyCap: number; custom: boolean };
      setValue(data.dailyCap.toFixed(2));
      setSaved(data.dailyCap);
      setCustom(data.custom);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 dark:border-neutral-800 dark:bg-neutral-950/40">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-neutral-700 dark:text-neutral-200">Daily spend limit</p>
          <p className="mt-0.5 text-xs text-neutral-500">
            Generation is blocked once today&apos;s spend hits this. Set <span className="font-medium">$0</span> to pause.
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${custom ? "bg-cerion-accent/10 text-cerion-accent" : "bg-neutral-200 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400"}`}>
          {custom ? "Custom" : "Default"}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 [color-scheme:light] focus-within:border-cerion-accent focus-within:ring-1 focus-within:ring-cerion-accent/30 dark:border-neutral-700 dark:bg-neutral-900 dark:[color-scheme:dark]">
          <span className="text-sm text-neutral-400">$</span>
          <input
            type="number"
            min={0}
            max={1000}
            step={0.5}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && valid) void save(parsed); }}
            className="w-20 bg-transparent px-0 py-2 text-sm tabular-nums text-neutral-900 outline-none placeholder:text-neutral-400 [appearance:textfield] dark:text-neutral-100 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <span className="shrink-0 text-xs text-neutral-400">/ day</span>
        </div>
        <button
          type="button"
          disabled={!dirty || busy}
          onClick={() => save(parsed)}
          className="rounded-lg bg-cerion-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cerion-accent-dark active:scale-[0.98] disabled:opacity-40"
        >
          {busy ? "Saving…" : "Save limit"}
        </button>
        {custom && (
          <button
            type="button"
            disabled={busy}
            onClick={() => save(defaultCap)}
            className="rounded-lg px-2 py-2 text-xs font-medium text-neutral-500 transition-colors hover:text-neutral-700 disabled:opacity-40 dark:hover:text-neutral-200"
          >
            Reset to ${defaultCap.toFixed(2)}
          </button>
        )}
      </div>

      {!valid && <p className="mt-2 text-xs text-red-600">Enter an amount between $0 and $1000.</p>}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      {saved !== null && !dirty && !error && valid && <p className="mt-2 text-xs text-emerald-600">Saved — limit is now ${saved.toFixed(2)}/day.</p>}
    </div>
  );
}
