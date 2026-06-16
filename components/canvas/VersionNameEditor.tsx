"use client";
/* eslint-disable react-hooks/set-state-in-effect -- intentional sync-from-prop effect */

import { useCallback, useEffect, useState } from "react";

export function VersionNameEditor({
  versionId,
  title,
  fallback,
  onRename,
  theme = "light",
}: {
  versionId: string;
  title: string | null;
  fallback: string;
  onRename: (versionId: string, name: string) => Promise<void>;
  theme?: "light" | "dark";
}) {
  const display = title ?? fallback;
  const [name, setName] = useState(display);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(title ?? fallback);
    setError(null);
  }, [versionId, title, fallback]);

  const save = useCallback(async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setName(display);
      return;
    }
    if (trimmed === display) return;
    setSaving(true);
    setError(null);
    try {
      await onRename(versionId, trimmed);
    } catch {
      setError("Could not save");
      setName(display);
    } finally {
      setSaving(false);
    }
  }, [name, display, versionId, onRename]);

  const isDark = theme === "dark";

  return (
    <div>
      <label
        className={`mb-1 block text-[10px] font-medium uppercase tracking-[0.1em] ${
          isDark ? "text-white/40" : "text-neutral-400"
        }`}
      >
        Display name
      </label>
      <input
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => { void save(); }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            setName(display);
            e.currentTarget.blur();
          }
        }}
        maxLength={80}
        className={
          isDark
            ? "h-9 w-full rounded-lg border border-white/15 bg-white/5 px-2.5 text-sm text-white outline-none placeholder:text-white/30 focus:border-white/30"
            : "h-9 w-full rounded-lg border border-neutral-200 bg-white px-2.5 text-sm text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-neutral-400"
        }
        placeholder="Name this version…"
      />
      {saving && <p className={`mt-1 text-[10px] ${isDark ? "text-white/40" : "text-neutral-400"}`}>Saving…</p>}
      {error && <p className="mt-1 text-[10px] text-red-500">{error}</p>}
    </div>
  );
}
