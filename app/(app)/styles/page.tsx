"use client";
/* eslint-disable react-hooks/set-state-in-effect -- one-time localStorage load on mount */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Search, Lock, LockOpen } from "lucide-react";
import { OUTPUT_PRESETS } from "@/lib/studio/outputPresets";
import { ALL_ADAPTERS } from "@/lib/engine/adapters";
import { shortModelName } from "@/lib/ui/modelLabel";
import type { AspectRatio, SeedreamImageSize } from "@/lib/engine/types";
import {
  loadStyles,
  persistStyles,
  addStyle,
  updateStyle,
  removeStyle,
  styleModels,
  type SavedStyle,
  type StyleSpec,
} from "@/lib/studio/styleLibrary";
import { fileToThumb } from "@/lib/studio/imageThumb";

const MAX_REFERENCES = 6;

const MODEL_OPTIONS = ALL_ADAPTERS.map((a) => ({ id: a.id, label: shortModelName(a.id) }));

const ASPECT_RATIOS: { value: AspectRatio; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "1:1", label: "1:1 Square" },
  { value: "4:3", label: "4:3 Landscape" },
  { value: "3:4", label: "3:4 Portrait" },
  { value: "3:2", label: "3:2" },
  { value: "2:3", label: "2:3" },
  { value: "16:9", label: "16:9 Wide" },
  { value: "9:16", label: "9:16 Tall" },
  { value: "21:9", label: "21:9 Ultrawide" },
];

const SIZE_OPTIONS: { value: SeedreamImageSize; label: string }[] = [
  { value: "square_hd", label: "Square HD" },
  { value: "portrait_4_3", label: "Portrait 3:4" },
  { value: "portrait_16_9", label: "Portrait 9:16" },
  { value: "landscape_4_3", label: "Landscape 4:3" },
  { value: "landscape_16_9", label: "Landscape 16:9" },
  { value: "auto_2K", label: "Auto 2K" },
  { value: "auto_4K", label: "Auto 4K" },
];

function newStyleId(): string {
  return `style-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function toggleId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

interface Draft {
  id: string | null;
  name: string;
  description: string;
  aspectRatio: AspectRatio;
  seedreamSize: SeedreamImageSize;
  geometryLock: boolean;
  modelIds: string[];
  references: string[];
  specs: StyleSpec[];
}

const EMPTY_DRAFT: Draft = {
  id: null,
  name: "",
  description: "",
  aspectRatio: OUTPUT_PRESETS[0].aspectRatio,
  seedreamSize: OUTPUT_PRESETS[0].seedreamSize,
  geometryLock: true,
  modelIds: [],
  references: [],
  specs: [],
};

export default function StylesPage() {
  const [styles, setStyles] = useState<SavedStyle[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => { setStyles(loadStyles()); }, []);

  function persist(next: SavedStyle[]) {
    setStyles(next);
    persistStyles(next);
  }

  function startEdit(s: SavedStyle) {
    setDraft({
      id: s.id,
      name: s.name,
      description: s.description ?? "",
      aspectRatio: s.aspectRatio,
      seedreamSize: s.seedreamSize,
      geometryLock: s.geometryLock,
      modelIds: styleModels(s),
      references: s.references ?? [],
      specs: s.specs ?? [],
    });
    setAdvanced(false);
  }

  async function addReferences(files: FileList | null) {
    if (!files || !draft) return;
    const room = MAX_REFERENCES - draft.references.length;
    const thumbs = (await Promise.all(Array.from(files).slice(0, room).map((f) => fileToThumb(f)))).filter(
      (t): t is string => !!t,
    );
    setDraft((d) => (d ? { ...d, references: [...d.references, ...thumbs].slice(0, MAX_REFERENCES) } : d));
  }

  function save() {
    if (!draft || !draft.name.trim()) return;
    const specs = draft.specs.map((s) => ({ item: s.item.trim(), detail: s.detail.trim() })).filter((s) => s.item || s.detail);
    const base = {
      name: draft.name.trim(),
      description: draft.description.trim() || undefined,
      aspectRatio: draft.aspectRatio,
      seedreamSize: draft.seedreamSize,
      geometryLock: draft.geometryLock,
      modelIds: draft.modelIds.length > 0 ? draft.modelIds : undefined,
      references: draft.references.length > 0 ? draft.references : undefined,
      specs: specs.length > 0 ? specs : undefined,
    };
    persist(draft.id ? updateStyle(styles, draft.id, base) : addStyle(styles, { id: newStyleId(), ...base }));
    setDraft(null);
  }

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return styles;
    return styles.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.description ?? "").toLowerCase().includes(q) ||
        styleModels(s).some((m) => shortModelName(m).toLowerCase().includes(q)),
    );
  }, [styles, search]);

  return (
    <main className="mx-auto w-full animate-fade-scale-in p-4 sm:p-6 lg:p-8">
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
            A style is a reusable generation preset — output framing, geometry lock and which model(s) to run —
            that you apply in a project&apos;s <span className="font-medium text-neutral-700">Create</span> tab. Your prompt stays yours; styles only set the setup.
          </p>
        </div>
        {!draft && (
          <button
            type="button"
            onClick={() => { setDraft({ ...EMPTY_DRAFT }); setAdvanced(false); }}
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
                <label className="mb-1.5 block text-xs font-medium text-neutral-700">Description <span className="font-normal text-neutral-400">(optional)</span></label>
                <input
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="What is this style for?"
                  maxLength={120}
                  className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm outline-none focus:border-neutral-400"
                />
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="block text-xs font-medium text-neutral-700">Output framing</label>
                  <button type="button" onClick={() => setAdvanced((v) => !v)} className="text-[11px] font-medium text-neutral-500 hover:text-neutral-800 hover:underline">
                    {advanced ? "Hide advanced" : "Advanced"}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {OUTPUT_PRESETS.map((p) => {
                    const active = draft.aspectRatio === p.aspectRatio && draft.seedreamSize === p.seedreamSize;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        title={p.hint}
                        onClick={() => setDraft({ ...draft, aspectRatio: p.aspectRatio, seedreamSize: p.seedreamSize })}
                        className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors ${
                          active ? "bg-neutral-900 text-white" : "border border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                {advanced && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-neutral-400">Aspect ratio (Nano / Ideogram)</span>
                      <select
                        value={draft.aspectRatio}
                        onChange={(e) => setDraft({ ...draft, aspectRatio: e.target.value as AspectRatio })}
                        className="h-9 w-full rounded-lg border border-neutral-200 px-2 text-xs outline-none focus:border-neutral-400"
                      >
                        {ASPECT_RATIOS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-neutral-400">Output size (Seedream)</span>
                      <select
                        value={draft.seedreamSize}
                        onChange={(e) => setDraft({ ...draft, seedreamSize: e.target.value as SeedreamImageSize })}
                        className="h-9 w-full rounded-lg border border-neutral-200 px-2 text-xs outline-none focus:border-neutral-400"
                      >
                        {SIZE_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                    </label>
                  </div>
                )}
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

            {/* Models */}
            <div className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
              <p className="text-xs font-medium text-neutral-700">Models</p>
              <p className="text-[11px] text-neutral-400">Pick the model(s) this style runs. Several = compare. Leave empty to keep the project&apos;s current choice.</p>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {MODEL_OPTIONS.map((m) => {
                  const selected = draft.modelIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setDraft({ ...draft, modelIds: toggleId(draft.modelIds, m.id) })}
                      className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors ${
                        selected ? "bg-neutral-900 text-white" : "border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300"
                      }`}
                    >
                      {selected ? "✓ " : ""}{m.label}
                    </button>
                  );
                })}
              </div>
              {draft.modelIds.length > 1 && (
                <p className="text-[11px] text-cerion-accent">Comparing {draft.modelIds.length} models — costs more per run.</p>
              )}
            </div>
          </div>

          {/* Reference images */}
          <div className="mt-5">
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-neutral-700">Reference images <span className="font-normal text-neutral-400">(furniture, structures, materials)</span></label>
              <span className="text-[10px] text-neutral-400">{draft.references.length}/{MAX_REFERENCES}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {draft.references.map((src, i) => (
                <div key={i} className="group relative h-20 w-20 overflow-hidden rounded-lg border border-neutral-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, references: draft.references.filter((_, j) => j !== i) })}
                    aria-label="Remove reference"
                    className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-[10px] text-white opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    ✕
                  </button>
                </div>
              ))}
              {draft.references.length < MAX_REFERENCES && (
                <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-neutral-300 text-[10px] text-neutral-400 hover:border-neutral-400 hover:text-neutral-600">
                  <span className="text-lg">+</span>
                  Add
                  <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void addReferences(e.target.files); e.target.value = ""; }} />
                </label>
              )}
            </div>
          </div>

          {/* Required elements / spec */}
          <div className="mt-5">
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-neutral-700">Required elements <span className="font-normal text-neutral-400">(what the style must include)</span></label>
              <button type="button" onClick={() => setDraft({ ...draft, specs: [...draft.specs, { item: "", detail: "" }] })} className="text-[11px] font-medium text-neutral-500 hover:text-neutral-800 hover:underline">
                + Add item
              </button>
            </div>
            {draft.specs.length === 0 ? (
              <p className="text-[11px] text-neutral-400">e.g. Sofa · L-shaped, 240cm, oak frame · Pendant light · 3 units</p>
            ) : (
              <div className="space-y-1.5">
                {draft.specs.map((row, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <input
                      value={row.item}
                      onChange={(e) => setDraft({ ...draft, specs: draft.specs.map((r, j) => (j === i ? { ...r, item: e.target.value } : r)) })}
                      placeholder="Element (e.g. Sofa)"
                      maxLength={40}
                      className="h-9 w-44 shrink-0 rounded-lg border border-neutral-200 px-2 text-xs outline-none focus:border-neutral-400"
                    />
                    <input
                      value={row.detail}
                      onChange={(e) => setDraft({ ...draft, specs: draft.specs.map((r, j) => (j === i ? { ...r, detail: e.target.value } : r)) })}
                      placeholder="Details / dimensions (e.g. 240cm, oak)"
                      maxLength={120}
                      className="h-9 flex-1 rounded-lg border border-neutral-200 px-2 text-xs outline-none focus:border-neutral-400"
                    />
                    <button type="button" onClick={() => setDraft({ ...draft, specs: draft.specs.filter((_, j) => j !== i) })} aria-label="Remove element" className="px-1.5 text-neutral-300 hover:text-red-500">✕</button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-5 flex items-center gap-2">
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
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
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
          <button type="button" onClick={() => { setDraft({ ...EMPTY_DRAFT }); setAdvanced(false); }} className="mt-6 min-h-[44px] rounded-lg bg-neutral-900 px-5 text-sm font-medium text-white hover:bg-neutral-800">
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
            const models = styleModels(s);
            return (
              <div key={s.id} className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <p className="truncate text-sm font-semibold text-neutral-900">{s.name}</p>
                  <span
                    title={s.geometryLock ? "Geometry lock on — keeps the building shape" : "Geometry lock off — free reinterpretation"}
                    className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase ${s.geometryLock ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-500"}`}
                  >
                    {s.geometryLock ? <Lock className="h-2.5 w-2.5" /> : <LockOpen className="h-2.5 w-2.5" />}
                    {s.geometryLock ? "Geometry" : "Free"}
                  </span>
                </div>
                {s.description && <p className="mb-2 line-clamp-2 text-[11px] text-neutral-500">{s.description}</p>}
                <span className="mb-2 w-fit rounded-md bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-600">
                  {preset?.label ?? `${s.aspectRatio} · ${s.seedreamSize}`}
                </span>
                <div className="mb-2 flex flex-wrap gap-1">
                  {models.length === 0 ? (
                    <span className="text-[11px] italic text-neutral-300">Any model (project default)</span>
                  ) : (
                    models.map((m) => (
                      <span key={m} className="rounded-md border border-neutral-200 px-1.5 py-0.5 text-[10px] text-neutral-600">{shortModelName(m)}</span>
                    ))
                  )}
                </div>
                {s.references && s.references.length > 0 && (
                  <div className="mb-2 flex gap-1">
                    {s.references.slice(0, 4).map((src, i) => (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img key={i} src={src} alt="" className="h-10 w-10 rounded-md border border-neutral-200 object-cover" />
                    ))}
                    {s.references.length > 4 && <span className="flex h-10 w-10 items-center justify-center rounded-md bg-neutral-100 text-[10px] text-neutral-500">+{s.references.length - 4}</span>}
                  </div>
                )}
                <div className="mb-3 flex-1">
                  {s.specs && s.specs.length > 0 && (
                    <p className="text-[10px] text-neutral-500">{s.specs.length} required element{s.specs.length > 1 ? "s" : ""}: {s.specs.map((sp) => sp.item).filter(Boolean).slice(0, 3).join(", ")}{s.specs.length > 3 ? "…" : ""}</p>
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
