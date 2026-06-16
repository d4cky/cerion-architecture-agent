"use client";
/* eslint-disable react-hooks/set-state-in-effect -- one-time localStorage load on mount */

import { useEffect, useState } from "react";
import { OUTPUT_PRESETS } from "@/lib/studio/outputPresets";
import {
  loadStyles,
  persistStyles,
  addStyle,
  updateStyle,
  removeStyle,
  styleBrief,
  type SavedStyle,
} from "@/lib/studio/styleLibrary";

function newStyleId(): string {
  return `style-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

interface Draft {
  id: string | null;
  name: string;
  presetId: string;
  geometryLock: boolean;
  briefText: string;
}

const EMPTY_DRAFT: Draft = {
  id: null,
  name: "",
  presetId: OUTPUT_PRESETS[0].id,
  geometryLock: true,
  briefText: "",
};

// Author and manage reusable styles from the dashboard — persisted in localStorage and
// shared with every project's studio (where they're applied to a generator).
export function StyleManager() {
  const [styles, setStyles] = useState<SavedStyle[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);

  useEffect(() => { setStyles(loadStyles()); }, []);

  function persist(next: SavedStyle[]) {
    setStyles(next);
    persistStyles(next);
  }

  function startEdit(s: SavedStyle) {
    const preset =
      OUTPUT_PRESETS.find((p) => p.aspectRatio === s.aspectRatio && p.seedreamSize === s.seedreamSize) ??
      OUTPUT_PRESETS[0];
    setDraft({ id: s.id, name: s.name, presetId: preset.id, geometryLock: s.geometryLock, briefText: styleBrief(s).join(", ") });
  }

  function save() {
    if (!draft || !draft.name.trim()) return;
    const preset = OUTPUT_PRESETS.find((p) => p.id === draft.presetId) ?? OUTPUT_PRESETS[0];
    const brief = draft.briefText.split(",").map((s) => s.trim()).filter(Boolean);
    const base = {
      name: draft.name.trim(),
      aspectRatio: preset.aspectRatio,
      seedreamSize: preset.seedreamSize,
      geometryLock: draft.geometryLock,
      brief: brief.length > 0 ? brief : undefined,
    };
    persist(draft.id ? updateStyle(styles, draft.id, base) : addStyle(styles, { id: newStyleId(), ...base }));
    setDraft(null);
  }

  return (
    <section className="mb-10 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-neutral-900">Style library</h2>
            {styles.length > 0 && (
              <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold text-neutral-500">{styles.length}</span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-neutral-500">
            Reusable looks (framing, geometry lock &amp; brief keywords). Apply them in any project&apos;s Create tab.
          </p>
        </div>
        {!draft && (
          <button
            type="button"
            onClick={() => setDraft({ ...EMPTY_DRAFT })}
            className="min-h-[36px] shrink-0 rounded-lg bg-neutral-900 px-3 text-xs font-medium text-white hover:bg-neutral-800"
          >
            + New style
          </button>
        )}
      </div>

      {draft && (
        <div className="mb-3 space-y-2.5 rounded-xl border border-neutral-300 bg-neutral-50 p-3">
          <input
            autoFocus
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            placeholder="Style name (e.g. Brutalist dusk)"
            maxLength={40}
            className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2.5 text-sm outline-none focus:border-neutral-400"
          />
          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-neutral-400">Output</p>
            <div className="flex flex-wrap gap-1.5">
              {OUTPUT_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, presetId: p.id })}
                  className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
                    draft.presetId === p.id ? "bg-neutral-900 text-white" : "border border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <input
            value={draft.briefText}
            onChange={(e) => setDraft({ ...draft, briefText: e.target.value })}
            placeholder="Brief keywords, comma-separated (exposed concrete, golden hour, aerial)"
            maxLength={200}
            className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2.5 text-sm outline-none focus:border-neutral-400"
          />
          <label className="flex items-center gap-2 text-xs text-neutral-600">
            <input
              type="checkbox"
              checked={draft.geometryLock}
              onChange={(e) => setDraft({ ...draft, geometryLock: e.target.checked })}
              className="h-4 w-4 rounded border-neutral-300 accent-neutral-900"
            />
            Lock layout &amp; proportions
          </label>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={save} disabled={!draft.name.trim()} className="h-9 rounded-lg bg-neutral-900 px-3 text-xs font-medium text-white disabled:opacity-40">
              {draft.id ? "Save changes" : "Create style"}
            </button>
            <button type="button" onClick={() => setDraft(null)} className="h-9 rounded-lg border border-neutral-200 px-3 text-xs text-neutral-500">Cancel</button>
          </div>
        </div>
      )}

      {styles.length === 0 && !draft ? (
        <div className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50/60 px-6 py-10 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-white text-2xl text-neutral-300 shadow-sm">⧉</div>
          <p className="text-sm font-medium text-neutral-600">No styles yet</p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-neutral-400">
            Create a reusable look — framing, geometry lock and brief keywords — and apply it in any project.
          </p>
          <button type="button" onClick={() => setDraft({ ...EMPTY_DRAFT })} className="mt-4 min-h-[38px] rounded-lg bg-neutral-900 px-4 text-xs font-medium text-white hover:bg-neutral-800">
            + Create your first style
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {styles.map((s) => {
            const preset = OUTPUT_PRESETS.find((p) => p.aspectRatio === s.aspectRatio && p.seedreamSize === s.seedreamSize);
            const brief = styleBrief(s);
            return (
              <div key={s.id} className="group flex flex-col rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <p className="truncate text-sm font-semibold text-neutral-900">{s.name}</p>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase ${s.geometryLock ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-500"}`}>
                    {s.geometryLock ? "🔒 Locked" : "Free"}
                  </span>
                </div>
                <span className="mb-2 w-fit rounded-md bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-600">
                  {preset?.label ?? "Custom framing"}
                </span>
                <div className="mb-3 flex flex-1 flex-wrap content-start gap-1">
                  {brief.length === 0 ? (
                    <span className="text-[11px] italic text-neutral-300">No brief keywords</span>
                  ) : (
                    brief.slice(0, 6).map((b) => (
                      <span key={b} className="rounded-md border border-neutral-200 px-1.5 py-0.5 text-[10px] text-neutral-600">{b}</span>
                    ))
                  )}
                </div>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => startEdit(s)} className="flex-1 rounded-lg border border-neutral-200 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50">Edit</button>
                  <button type="button" onClick={() => persist(removeStyle(styles, s.id))} aria-label={`Delete ${s.name}`} className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs text-red-500 hover:bg-red-50">✕</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
