"use client";
/* eslint-disable react-hooks/set-state-in-effect -- one-time localStorage load on mount */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { OUTPUT_PRESETS } from "@/lib/studio/outputPresets";
import { BRIEF_CHIP_GROUPS, toggleBriefPhrase, addBriefKeyword } from "@/lib/studio/briefChips";
import {
  loadStyles,
  persistStyles,
  addStyle,
  updateStyle,
  removeStyle,
  styleBrief,
  type SavedStyle,
} from "@/lib/studio/styleLibrary";

const PREDEFINED_BRIEF = new Set(BRIEF_CHIP_GROUPS.flatMap((g) => g.options.map((o) => o.toLowerCase())));

function newStyleId(): string {
  return `style-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

interface Draft {
  id: string | null;
  name: string;
  presetId: string;
  geometryLock: boolean;
  brief: string[];
}

const EMPTY_DRAFT: Draft = {
  id: null,
  name: "",
  presetId: OUTPUT_PRESETS[0].id,
  geometryLock: true,
  brief: [],
};

export default function StylesPage() {
  const [styles, setStyles] = useState<SavedStyle[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [keywordDraft, setKeywordDraft] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => { setStyles(loadStyles()); }, []);

  function persist(next: SavedStyle[]) {
    setStyles(next);
    persistStyles(next);
  }

  function startEdit(s: SavedStyle) {
    const preset =
      OUTPUT_PRESETS.find((p) => p.aspectRatio === s.aspectRatio && p.seedreamSize === s.seedreamSize) ??
      OUTPUT_PRESETS[0];
    setDraft({ id: s.id, name: s.name, presetId: preset.id, geometryLock: s.geometryLock, brief: styleBrief(s) });
    setKeywordDraft("");
  }

  function save() {
    if (!draft || !draft.name.trim()) return;
    const preset = OUTPUT_PRESETS.find((p) => p.id === draft.presetId) ?? OUTPUT_PRESETS[0];
    const base = {
      name: draft.name.trim(),
      aspectRatio: preset.aspectRatio,
      seedreamSize: preset.seedreamSize,
      geometryLock: draft.geometryLock,
      brief: draft.brief.length > 0 ? draft.brief : undefined,
    };
    persist(draft.id ? updateStyle(styles, draft.id, base) : addStyle(styles, { id: newStyleId(), ...base }));
    setDraft(null);
  }

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return styles;
    return styles.filter(
      (s) => s.name.toLowerCase().includes(q) || styleBrief(s).some((b) => b.toLowerCase().includes(q)),
    );
  }, [styles, search]);

  return (
    <main className="mx-auto max-w-[1400px] animate-fade-scale-in p-4 sm:p-6 lg:p-8">
      <Link href="/dashboard" className="mb-4 inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-800">
        ← Studio
      </Link>

      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">Style library</h1>
            {styles.length > 0 && (
              <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-500">{styles.length}</span>
            )}
          </div>
          <p className="mt-1 max-w-2xl text-sm text-neutral-500">
            A style bundles a look — output framing, geometry lock, and brief keywords (materials, lighting, camera) —
            that you can reuse across every project. Apply one in a project&apos;s <span className="font-medium text-neutral-700">Create</span> tab.
          </p>
        </div>
        {!draft && (
          <button
            type="button"
            onClick={() => { setDraft({ ...EMPTY_DRAFT, brief: [] }); setKeywordDraft(""); }}
            className="min-h-[44px] shrink-0 rounded-lg bg-neutral-900 px-5 text-sm font-medium text-white hover:bg-neutral-800"
          >
            + New style
          </button>
        )}
      </div>

      {/* Editor */}
      {draft && (
        <div className="mb-6 rounded-2xl border border-neutral-300 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-base font-semibold text-neutral-900">{draft.id ? "Edit style" : "New style"}</h2>
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-neutral-700">Name</label>
                <input
                  autoFocus
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="e.g. Brutalist dusk"
                  maxLength={40}
                  className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm outline-none focus:border-neutral-400"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-neutral-700">Output framing</label>
                <div className="flex flex-wrap gap-1.5">
                  {OUTPUT_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      title={p.hint}
                      onClick={() => setDraft({ ...draft, presetId: p.id })}
                      className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors ${
                        draft.presetId === p.id ? "bg-neutral-900 text-white" : "border border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-neutral-600">
                <input
                  type="checkbox"
                  checked={draft.geometryLock}
                  onChange={(e) => setDraft({ ...draft, geometryLock: e.target.checked })}
                  className="h-4 w-4 rounded border-neutral-300 accent-neutral-900"
                />
                Lock layout &amp; proportions
              </label>
            </div>

            {/* Brief builder */}
            <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
              <p className="text-xs font-medium text-neutral-700">Brief keywords</p>
              {BRIEF_CHIP_GROUPS.map((group) => (
                <div key={group.id}>
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-neutral-400">{group.label}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {group.options.map((phrase) => {
                      const selected = draft.brief.some((b) => b.toLowerCase() === phrase.toLowerCase());
                      return (
                        <button
                          key={phrase}
                          type="button"
                          onClick={() => setDraft({ ...draft, brief: toggleBriefPhrase(draft.brief, phrase) })}
                          className={`min-h-[28px] rounded-lg px-2 text-[11px] font-medium transition-colors ${
                            selected ? "bg-neutral-900 text-white" : "border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300"
                          }`}
                        >
                          {selected ? "✓ " : "+ "}{phrase}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <div>
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-neutral-400">Your keywords</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {draft.brief.filter((b) => !PREDEFINED_BRIEF.has(b.toLowerCase())).map((tag) => (
                    <span key={tag} className="inline-flex items-center gap-1 rounded-lg bg-neutral-900 px-2 py-1 text-[11px] font-medium text-white">
                      {tag}
                      <button type="button" onClick={() => setDraft({ ...draft, brief: toggleBriefPhrase(draft.brief, tag) })} aria-label={`Remove ${tag}`} className="text-white/60 hover:text-white">✕</button>
                    </span>
                  ))}
                  <input
                    value={keywordDraft}
                    onChange={(e) => setKeywordDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setDraft({ ...draft, brief: addBriefKeyword(draft.brief, keywordDraft) }); setKeywordDraft(""); } }}
                    placeholder="add keyword + Enter"
                    maxLength={40}
                    className="h-8 min-w-[9rem] flex-1 rounded-lg border border-neutral-200 bg-white px-2 text-[11px] outline-none focus:border-neutral-400"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2">
            <button type="button" onClick={save} disabled={!draft.name.trim()} className="h-10 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white disabled:opacity-40">
              {draft.id ? "Save changes" : "Create style"}
            </button>
            <button type="button" onClick={() => setDraft(null)} className="h-10 rounded-lg border border-neutral-200 px-4 text-sm text-neutral-500">Cancel</button>
          </div>
        </div>
      )}

      {/* Search */}
      {styles.length > 0 && (
        <div className="relative mb-5 max-w-md">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400">⌕</span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search styles by name or keyword…"
            className="min-h-[42px] w-full rounded-xl border border-neutral-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-neutral-400 focus:ring-2 focus:ring-neutral-900/5"
          />
        </div>
      )}

      {/* Grid */}
      {styles.length === 0 && !draft ? (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-16 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-neutral-100 text-3xl text-neutral-400">⧉</div>
          <h2 className="text-lg font-medium text-neutral-800">No styles yet</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-neutral-500">
            Create a reusable look once, then apply it in any project to keep your renders consistent.
          </p>
          <button type="button" onClick={() => { setDraft({ ...EMPTY_DRAFT, brief: [] }); }} className="mt-6 min-h-[44px] rounded-lg bg-neutral-900 px-5 text-sm font-medium text-white hover:bg-neutral-800">
            + Create your first style
          </button>
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-10 text-center text-sm text-neutral-500">
          No styles match “{search}”.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((s) => {
            const preset = OUTPUT_PRESETS.find((p) => p.aspectRatio === s.aspectRatio && p.seedreamSize === s.seedreamSize);
            const brief = styleBrief(s);
            return (
              <div key={s.id} className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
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
                    brief.slice(0, 8).map((b) => (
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
    </main>
  );
}
