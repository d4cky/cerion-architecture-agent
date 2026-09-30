"use client";

import { useEffect, useState } from "react";

type Prefs = { available: false } | { available: true; improveModels: boolean; locked: boolean; updatedAt: string | null };

/**
 * "Improve Cerion": whether this account's prompts and renders may be used to train and evaluate
 * Cerion's own models. On by default (disclosed at sign-up), switchable here any time. A studio
 * whose agreement excludes it sees the switch locked off.
 */
export default function ImproveCerionSetting() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/account/preferences")
      .then((r) => r.json())
      .then((p: Prefs) => setPrefs(p))
      .catch(() => setError("Couldn't load this setting."));
  }, []);

  if (error && !prefs) return <p className="mt-3 text-sm text-red-600">{error}</p>;
  if (!prefs) return <p className="mt-3 text-sm text-neutral-400">Loading…</p>;
  if (!prefs.available) return null;

  const on = prefs.improveModels;
  async function toggle() {
    if (!prefs || !prefs.available || prefs.locked) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ improveModels: !on }),
      });
      const body = (await res.json().catch(() => ({}))) as Prefs & { error?: string };
      if (!res.ok && body.error !== "locked_by_agreement") throw new Error(body.error ?? "save_failed");
      if ("improveModels" in body) setPrefs(body);
    } catch {
      setError("Couldn't save. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 flex items-start justify-between gap-4">
      <div className="text-sm text-neutral-500">
        <p>
          Let Cerion use my prompts and renders, kept apart from my account details, to train and evaluate its own models. Never sold, never shown
          to other customers.{" "}
          <a href="/legal/ai#improving" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-neutral-700 dark:hover:text-neutral-300">
            How this works
          </a>
        </p>
        {prefs.locked && <p className="mt-1.5 text-xs text-neutral-400">Kept off by your studio&apos;s agreement with Cerion.</p>}
        {!prefs.locked && !on && prefs.updatedAt && (
          <p className="mt-1.5 text-xs text-neutral-400">Off since {new Date(prefs.updatedAt).toLocaleDateString()} — nothing you make is used for training.</p>
        )}
        {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Improve Cerion"
        disabled={busy || prefs.locked}
        onClick={() => void toggle()}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
          on ? "bg-cerion-accent" : "bg-neutral-300 dark:bg-neutral-700"
        }`}
      >
        <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-5" : "translate-x-0.5"}`} />
      </button>
    </div>
  );
}
