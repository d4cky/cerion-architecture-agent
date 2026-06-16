"use client";
/* eslint-disable react-hooks/set-state-in-effect -- one-time localStorage load on mount (avoids hydration mismatch) */

import { useEffect, useMemo, useState } from "react";
import { ALL_ADAPTERS, estimateLoopCost } from "@/lib/engine/adapters";
import { nextGeneratorName } from "@/lib/studio/generatorNames";
import { OUTPUT_PRESETS, activeOutputPresetId } from "@/lib/studio/outputPresets";
import { BRIEF_CHIP_GROUPS, toggleBriefPhrase, addBriefKeyword, mergeBrief, composeBrief } from "@/lib/studio/briefChips";
import { loadStyles, persistStyles, addStyle, removeStyle, updateStyle, styleBrief, type SavedStyle } from "@/lib/studio/styleLibrary";
import { shortModelName } from "@/lib/ui/modelLabel";
import type { AspectRatio, InputType, Mode, Resolution, SeedreamImageSize } from "@/lib/engine/types";
import type { LiveCandidate, LoopStatus } from "@/hooks/useGenerateLoop";
import { runBatch, BatchOverBudget } from "@/lib/board/runner";
import type { CardStatus } from "@/lib/board/runner";
import { CandidateGrid } from "./CandidateGrid";

const PREDEFINED_BRIEF = new Set(BRIEF_CHIP_GROUPS.flatMap((g) => g.options.map((o) => o.toLowerCase())));

function freshStyleId(): string {
  return `style-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const QUICK_RATIOS: { value: AspectRatio; label: string }[] = [
  { value: "1:1", label: "1:1" },
  { value: "16:9", label: "16:9" },
  { value: "9:16", label: "9:16" },
  { value: "4:3", label: "4:3" },
  { value: "3:2", label: "3:2" },
];

const ALL_RATIOS: { value: AspectRatio; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "1:1", label: "1:1 Square" },
  { value: "5:4", label: "5:4" },
  { value: "4:5", label: "4:5" },
  { value: "4:3", label: "4:3 Landscape" },
  { value: "3:4", label: "3:4 Portrait" },
  { value: "3:2", label: "3:2 Landscape" },
  { value: "2:3", label: "2:3 Portrait" },
  { value: "16:9", label: "16:9 Wide" },
  { value: "9:16", label: "9:16 Tall" },
  { value: "21:9", label: "21:9 Ultrawide" },
];

const SEEDREAM_SIZES: { value: SeedreamImageSize; label: string }[] = [
  { value: "square_hd", label: "Square HD" },
  { value: "square", label: "Square" },
  { value: "portrait_4_3", label: "Portrait 3:4" },
  { value: "portrait_16_9", label: "Portrait 9:16" },
  { value: "landscape_4_3", label: "Landscape 4:3" },
  { value: "landscape_16_9", label: "Landscape 16:9" },
  { value: "auto_2K", label: "Auto 2K" },
  { value: "auto_4K", label: "Auto 4K" },
];

export interface StudioGenerateOptions {
  mode?: Mode;
  aspectRatio?: AspectRatio;
  seedreamSize?: SeedreamImageSize;
  models?: string[];
  geometryLock?: boolean;
  appendResults?: boolean;
  generatorId?: string;
  batchId?: string;
  generatorLabel?: string;
}

type GeneratorStatus = "idle" | "running" | "done" | "error";

interface ImageGenerator {
  id: string;
  name: string;
  prompt: string;
  /** One or more models to run. One = a single render; several = a side-by-side comparison. */
  modelIds: string[];
  aspectRatio: AspectRatio;
  seedreamSize: SeedreamImageSize;
  /** Structured brief tags (materials, lighting, camera, custom keywords) composed into the prompt. */
  brief: string[];
  status: GeneratorStatus;
}

const SEEDREAM_TO_ASPECT: Partial<Record<SeedreamImageSize, AspectRatio>> = {
  square_hd: "1:1",
  square: "1:1",
  portrait_4_3: "3:4",
  portrait_16_9: "9:16",
  landscape_4_3: "4:3",
  landscape_16_9: "16:9",
  auto_2K: "auto",
  auto_4K: "auto",
};

function isNano(id: string) { return id.includes("nano-banana-pro"); }
function isSeedream(id: string) { return id.includes("seedream"); }
function isIdeogram(id: string) { return id.includes("ideogram"); }

function statusBadge(
  cardStatus: CardStatus | undefined,
  generatorStatus: GeneratorStatus,
): { label: string; cls: string } {
  const s = cardStatus ?? generatorStatus;
  if (s === "running" || s === "generating") return { label: "Generating…", cls: "bg-blue-50 text-blue-700 ring-blue-200" };
  if (s === "queued") return { label: "Queued", cls: "bg-amber-50 text-amber-700 ring-amber-200" };
  if (s === "done") return { label: "Done", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" };
  if (s === "error" || s === "failed") return { label: "Failed", cls: "bg-red-50 text-red-700 ring-red-200" };
  return { label: "Ready", cls: "bg-neutral-100 text-neutral-600 ring-neutral-200" };
}

function truncatePrompt(text: string, max = 72) {
  const t = text.trim();
  if (t.length <= max) return t || "No prompt yet — tap to write one";
  return `${t.slice(0, max)}…`;
}

function RunProgress({
  status,
  candidates,
}: {
  status: LoopStatus;
  candidates: LiveCandidate[];
}) {
  if (status !== "generating" && candidates.length === 0) return null;
  const pending = candidates.filter((c) => c.queueStatus && !c.imageUrl);
  const done = candidates.filter((c) => c.imageUrl);

  return (
    <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5">
      <div className="flex items-center gap-2 text-xs text-neutral-600">
        {status === "generating" && (
          <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-blue-500" />
        )}
        {pending.length > 0 && (
          <span>{pending.map((c) => shortModelName(c.modelId)).join(", ")} running…</span>
        )}
        {pending.length === 0 && status === "generating" && <span>Waiting for models…</span>}
        {status !== "generating" && done.length > 0 && (
          <span className="text-emerald-700">{done.length} result{done.length > 1 ? "s" : ""} ready</span>
        )}
      </div>
    </div>
  );
}

export function GenerationStudioPanel({
  disabled,
  inputKind,
  hasSourceImage,
  candidates,
  status,
  currentPrompt,
  suggestedModelId,
  onDeleteCandidate,
  onSubmit,
}: {
  disabled: boolean;
  inputKind: InputType;
  hasSourceImage?: boolean;
  candidates: LiveCandidate[];
  status: LoopStatus;
  currentPrompt?: string | null;
  suggestedModelId?: string | null;
  onDeleteCandidate?: (id: string) => void;
  onSubmit: (instruction: string, opts: StudioGenerateOptions) => Promise<unknown> | unknown;
}) {
  const supportedModels = useMemo(
    () => ALL_ADAPTERS.filter((a) => a.supports(inputKind, hasSourceImage ?? false)),
    [inputKind, hasSourceImage],
  );
  const defaultModel = supportedModels.find((a) =>
    inputKind === "text_to_image" && !hasSourceImage ? a.id.includes("ideogram") : isSeedream(a.id),
  ) ?? supportedModels[0];

  const makeGenerator = (name: string, prompt = "", modelId?: string): ImageGenerator => ({
    id: `generator-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name,
    prompt,
    modelIds: [modelId && supportedModels.some((m) => m.id === modelId) ? modelId : (defaultModel?.id ?? "")].filter(Boolean),
    aspectRatio: "16:9",
    seedreamSize: "landscape_16_9",
    brief: [],
    status: "idle",
  });

  const [generators, setGenerators] = useState<ImageGenerator[]>(() => [
    makeGenerator(nextGeneratorName([])),
  ]);
  const [activeId, setActiveId] = useState<string | null>(() => null);
  const [runningAll, setRunningAll] = useState(false);
  const [cardStatuses, setCardStatuses] = useState<Record<string, CardStatus>>({});
  const [batchError, setBatchError] = useState<BatchOverBudget | null>(null);
  // Geometry Lock applies wherever there's existing geometry to preserve (any image edit).
  const showGeometryLock = inputKind !== "text_to_image" || !!hasSourceImage;
  const [geometryLock, setGeometryLock] = useState(true);
  const [briefOpen, setBriefOpen] = useState(false);
  const [styles, setStyles] = useState<SavedStyle[]>([]);
  const [savingStyle, setSavingStyle] = useState(false);
  const [styleName, setStyleName] = useState("");
  // Inline editor for an existing style (customization).
  const [editingStyleId, setEditingStyleId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editBrief, setEditBrief] = useState("");
  const [editLock, setEditLock] = useState(true);
  // Custom keyword draft for the brief, keyed by generator id.
  const [keywordDraft, setKeywordDraft] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => { setStyles(loadStyles()); }, []);

  function persist(next: SavedStyle[]) {
    setStyles(next);
    persistStyles(next);
  }

  function toggleBrief(generator: ImageGenerator, phrase: string) {
    updateGenerator(generator.id, { brief: toggleBriefPhrase(generator.brief, phrase) });
  }

  function addKeyword(generator: ImageGenerator) {
    const next = addBriefKeyword(generator.brief, keywordDraft);
    updateGenerator(generator.id, { brief: next });
    setKeywordDraft("");
  }

  function saveCurrentStyle(generator: ImageGenerator) {
    const name = styleName.trim();
    if (!name) return;
    persist(addStyle(styles, {
      id: freshStyleId(),
      name,
      aspectRatio: generator.aspectRatio,
      seedreamSize: generator.seedreamSize,
      geometryLock,
      brief: generator.brief.length > 0 ? [...generator.brief] : undefined,
    }));
    setStyleName("");
    setSavingStyle(false);
  }

  function startEditStyle(style: SavedStyle) {
    setEditingStyleId(style.id);
    setEditName(style.name);
    setEditBrief(styleBrief(style).join(", "));
    setEditLock(style.geometryLock);
    setSavingStyle(false);
  }

  function saveEditStyle(generator: ImageGenerator, recaptureFraming: boolean) {
    if (!editingStyleId || !editName.trim()) return;
    const brief = editBrief.split(",").map((s) => s.trim()).filter(Boolean);
    persist(updateStyle(styles, editingStyleId, {
      name: editName.trim(),
      brief: brief.length > 0 ? brief : undefined,
      note: undefined,
      geometryLock: editLock,
      ...(recaptureFraming ? { aspectRatio: generator.aspectRatio, seedreamSize: generator.seedreamSize } : {}),
    }));
    setEditingStyleId(null);
  }

  function applyStyle(generator: ImageGenerator, style: SavedStyle) {
    updateGenerator(generator.id, {
      aspectRatio: style.aspectRatio,
      seedreamSize: style.seedreamSize,
      brief: mergeBrief(generator.brief, styleBrief(style)),
    });
    if (showGeometryLock) setGeometryLock(style.geometryLock);
  }

  const activeGenerator = generators.find((g) => g.id === activeId) ?? generators[0];
  const resolvedActiveId = activeGenerator?.id ?? generators[0]?.id;

  // The generator's selected models, filtered to those valid for the current mode; never empty.
  const getGeneratorModelIds = (generator: ImageGenerator): string[] => {
    const valid = generator.modelIds.filter((id) => supportedModels.some((m) => m.id === id));
    return valid.length > 0 ? valid : [defaultModel?.id ?? ""].filter(Boolean);
  };
  const isComparing = (generator: ImageGenerator) => getGeneratorModelIds(generator).length > 1;

  function toggleGeneratorModel(generatorId: string, modelId: string) {
    setGenerators((prev) =>
      prev.map((g) => {
        if (g.id !== generatorId) return g;
        const has = g.modelIds.includes(modelId);
        const next = has ? g.modelIds.filter((id) => id !== modelId) : [...g.modelIds, modelId];
        return { ...g, modelIds: next.length > 0 ? next : g.modelIds }; // keep at least one
      }),
    );
  }

  const estimatedCost = generators.reduce(
    (sum, g) => sum + estimateLoopCost({ modelIds: getGeneratorModelIds(g), resolution: "draft" as Resolution }),
    0,
  );
  const readyCount = generators.filter((g) => g.prompt.trim()).length;
  const isBusy = disabled || runningAll;

  const workflowHint =
    inputKind === "text_to_image" && !hasSourceImage
      ? "Describe a scene from scratch — Ideogram is best for architectural style and text."
      : hasSourceImage
        ? "Describe changes to the image currently in the viewer."
        : "Write a prompt, pick a model, then generate.";

  function updateGenerator(id: string, patch: Partial<ImageGenerator>) {
    setGenerators((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function addGenerator(prompt = "", modelId?: string) {
    const name = nextGeneratorName(generators.map((g) => g.name));
    const next = makeGenerator(name, prompt, modelId ?? defaultModel?.id);
    setGenerators((prev) => [...prev, next]);
    setActiveId(next.id);
  }

  function duplicateGenerator(generator: ImageGenerator) {
    const name = nextGeneratorName(generators.map((g) => g.name));
    const next: ImageGenerator = {
      ...generator,
      id: `generator-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name,
      status: "idle",
      modelIds: [...getGeneratorModelIds(generator)],
      brief: [...generator.brief],
    };
    setGenerators((prev) => [...prev, next]);
    setActiveId(next.id);
  }

  function deleteGenerator(id: string) {
    setGenerators((prev) => {
      if (prev.length === 1) return prev;
      const next = prev.filter((g) => g.id !== id);
      if (activeId === id) setActiveId(next[0]?.id ?? null);
      return next;
    });
  }

  async function runGenerator(generator: ImageGenerator, opts: { fromBoardRun?: boolean } = {}) {
    if (!generator.prompt.trim() || (isBusy && !opts.fromBoardRun)) return;
    const prompt = composeBrief(generator.prompt, generator.brief);
    const modelIds = getGeneratorModelIds(generator);
    if (modelIds.length === 0) return;

    setActiveId(generator.id);
    updateGenerator(generator.id, { status: "running" });
    try {
      const comparing = isComparing(generator);
      const effectiveAspectRatio = comparing
        ? (SEEDREAM_TO_ASPECT[generator.seedreamSize] ?? generator.aspectRatio)
        : generator.aspectRatio;
      const result = await onSubmit(prompt, {
        mode: comparing ? "quality" : "cost",
        aspectRatio: effectiveAspectRatio,
        seedreamSize: generator.seedreamSize,
        models: modelIds,
        geometryLock: showGeometryLock ? geometryLock : undefined,
        generatorId: generator.id,
      });
      updateGenerator(generator.id, { status: result === null ? "error" : "done" });
    } catch {
      updateGenerator(generator.id, { status: "error" });
    }
  }

  async function runAllGenerators() {
    const runnable = generators.filter((g) => g.prompt.trim());
    if (runnable.length === 0) return;
    setBatchError(null);
    setRunningAll(true);

    const batchId = crypto.randomUUID();
    const specs = runnable.map((g) => ({
      id: g.id,
      label: g.name,
      modelIds: getGeneratorModelIds(g),
      resolution: "draft" as Resolution,
    }));

    try {
      await runBatch(
        specs,
        async (spec) => {
          const g = generators.find((x) => x.id === spec.id);
          if (!g) return;
          setActiveId(g.id);
          updateGenerator(g.id, { status: "running" });
          const comparing = isComparing(g);
          const effectiveAspectRatio = comparing
            ? (SEEDREAM_TO_ASPECT[g.seedreamSize] ?? g.aspectRatio)
            : g.aspectRatio;
          const result = await onSubmit(composeBrief(g.prompt, g.brief), {
            mode: comparing ? "quality" : "cost",
            aspectRatio: effectiveAspectRatio,
            seedreamSize: g.seedreamSize,
            models: spec.modelIds,
            geometryLock: showGeometryLock ? geometryLock : undefined,
            generatorId: g.id,
            batchId,
            generatorLabel: g.name,
          });
          updateGenerator(g.id, { status: result === null ? "error" : "done" });
        },
        ({ cardId, status: cardStatus }) => {
          setCardStatuses((prev) => ({ ...prev, [cardId]: cardStatus }));
          if (cardStatus === "queued" || cardStatus === "generating") {
            updateGenerator(cardId, { status: "running" });
          }
        },
      );
    } catch (e) {
      if (e instanceof BatchOverBudget) {
        setBatchError(e);
        for (const g of runnable) updateGenerator(g.id, { status: "idle" });
      }
    } finally {
      setRunningAll(false);
      setCardStatuses({});
    }
  }

  function renderExpandedCard(generator: ImageGenerator) {
    const generatorModelIds = getGeneratorModelIds(generator);
    const effectiveModelId = generatorModelIds[0];
    const comparing = generatorModelIds.length > 1;
    const generatorCost = estimateLoopCost({ modelIds: generatorModelIds, resolution: "draft" });
    const showNanoPicker = !comparing && (isNano(effectiveModelId) || isIdeogram(effectiveModelId));
    const showSeedreamPicker = !comparing && isSeedream(effectiveModelId);
    const generatorCandidates = candidates.filter((c) => c.generatorId === generator.id);
    const badge = statusBadge(cardStatuses[generator.id], generator.status);

    return (
      <div className="overflow-hidden rounded-2xl border-2 border-neutral-900 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-neutral-100 bg-neutral-50 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-neutral-900">{generator.name}</p>
            <p className="text-[11px] text-neutral-500">≈ ${generatorCost.toFixed(2)} per run</p>
          </div>
          <span className={`rounded-full px-2.5 py-1 text-[10px] font-medium ring-1 ring-inset ${badge.cls}`}>
            {badge.label}
          </span>
        </div>

        <div className="space-y-4 p-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-700">Prompt</label>
            <textarea
              value={generator.prompt}
              onChange={(e) => updateGenerator(generator.id, { prompt: e.target.value })}
              disabled={isBusy}
              rows={5}
              placeholder="e.g. Modern glass tower at golden hour, warm marble lobby, soft overcast light…"
              className="w-full resize-y rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm leading-relaxed text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-neutral-400 focus:ring-2 focus:ring-neutral-900/5 disabled:opacity-50"
            />

            <button
              type="button"
              onClick={() => setBriefOpen((v) => !v)}
              className="mt-1.5 text-[11px] font-medium text-neutral-500 underline-offset-2 hover:text-neutral-800 hover:underline"
            >
              {briefOpen ? "Hide" : "Add"} brief details (material, light, camera…)
              {generator.brief.length > 0 && <span className="text-neutral-900"> · {generator.brief.length} selected</span>}
            </button>
            {briefOpen && (
              <div className="mt-2 space-y-2.5 rounded-xl border border-neutral-200 bg-neutral-50 p-2.5">
                {BRIEF_CHIP_GROUPS.map((group) => (
                  <div key={group.id}>
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-neutral-400">{group.label}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {group.options.map((phrase) => {
                        const selected = generator.brief.some((b) => b.toLowerCase() === phrase.toLowerCase());
                        return (
                          <button
                            key={phrase}
                            type="button"
                            aria-pressed={selected}
                            disabled={isBusy}
                            onClick={() => toggleBrief(generator, phrase)}
                            className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                              selected
                                ? "bg-neutral-900 text-white"
                                : "border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300"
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
                    {generator.brief.filter((b) => !PREDEFINED_BRIEF.has(b.toLowerCase())).map((tag) => (
                      <span key={tag} className="inline-flex items-center gap-1 rounded-lg bg-neutral-900 px-2.5 py-1 text-[11px] font-medium text-white">
                        {tag}
                        <button type="button" onClick={() => toggleBrief(generator, tag)} aria-label={`Remove ${tag}`} className="text-white/60 hover:text-white">✕</button>
                      </span>
                    ))}
                    <input
                      value={keywordDraft}
                      onChange={(e) => setKeywordDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addKeyword(generator); } }}
                      disabled={isBusy}
                      placeholder="add keyword + Enter"
                      maxLength={40}
                      className="h-8 min-w-[10rem] flex-1 rounded-lg border border-neutral-200 bg-white px-2 text-[11px] outline-none focus:border-neutral-400"
                    />
                    <button type="button" onClick={() => addKeyword(generator)} disabled={isBusy || !keywordDraft.trim()} className="h-8 rounded-lg border border-neutral-200 px-2.5 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-40">Add</button>
                  </div>
                </div>
              </div>
            )}
            {showGeometryLock && (
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-neutral-600">
                <input
                  type="checkbox"
                  checked={geometryLock}
                  onChange={(e) => setGeometryLock(e.target.checked)}
                  disabled={isBusy}
                  className="h-4 w-4 rounded border-neutral-300 accent-neutral-900"
                />
                <span className="font-medium">Lock layout &amp; proportions</span>
                <span className="text-neutral-400">— keep the building&apos;s geometry, change only what you describe</span>
              </label>
            )}

            {(generator.prompt.trim() || generator.brief.length > 0) && (() => {
              const finalPrompt = composeBrief(generator.prompt, generator.brief);
              return (
                <div className="mt-2 rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-2">
                  <div className="mb-0.5 flex items-center justify-between gap-2">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-neutral-400">Final prompt sent</p>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] tabular-nums text-neutral-400">{finalPrompt.length} chars</span>
                      <button
                        type="button"
                        onClick={() => { void navigator.clipboard?.writeText(finalPrompt); setCopiedId(generator.id); setTimeout(() => setCopiedId((c) => (c === generator.id ? null : c)), 1500); }}
                        className="text-[10px] font-medium text-neutral-500 hover:text-neutral-800 hover:underline"
                      >
                        {copiedId === generator.id ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                  <p className="break-words text-[11px] leading-relaxed text-neutral-600">{finalPrompt || "—"}</p>
                  {showGeometryLock && geometryLock && (
                    <p className="mt-1 text-[10px] text-neutral-400">🔒 Geometry lock adds a preserve-layout instruction.</p>
                  )}
                </div>
              );
            })()}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-700">Output</label>
            <div className="flex flex-wrap gap-1.5">
              {OUTPUT_PRESETS.map((p) => {
                const active = activeOutputPresetId(isSeedream(effectiveModelId), generator.aspectRatio, generator.seedreamSize) === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    title={p.hint}
                    disabled={isBusy}
                    onClick={() => updateGenerator(generator.id, { aspectRatio: p.aspectRatio, seedreamSize: p.seedreamSize })}
                    className={`min-h-[36px] rounded-lg px-2.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                      active
                        ? "bg-neutral-900 text-white"
                        : "border border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-neutral-700">
              <span>Models</span>
              {comparing && (
                <span className="rounded-full bg-cyan-50 px-2 py-0.5 text-[10px] font-semibold text-cyan-700">
                  Comparing {generatorModelIds.length}
                </span>
              )}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {supportedModels.map((m) => {
                const selected = generatorModelIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={selected}
                    disabled={isBusy}
                    onClick={() => toggleGeneratorModel(generator.id, m.id)}
                    className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors disabled:opacity-50 ${
                      selected
                        ? "bg-neutral-900 text-white"
                        : "border border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
                    }`}
                  >
                    {selected && <span className="mr-1">✓</span>}
                    {shortModelName(m.id)}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-neutral-400">
              {comparing
                ? `Runs all ${generatorModelIds.length} side by side, then picks the best — costs more.`
                : "Pick one model, or select several to compare them side by side."}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {showNanoPicker && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-neutral-700">Aspect ratio</label>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_RATIOS.map((r) => (
                    <button
                      key={r.value}
                      type="button"
                      disabled={isBusy}
                      onClick={() => updateGenerator(generator.id, { aspectRatio: r.value })}
                      className={`min-h-[36px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
                        generator.aspectRatio === r.value
                          ? "bg-neutral-900 text-white"
                          : "border border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                  <select
                    value={generator.aspectRatio}
                    onChange={(e) => updateGenerator(generator.id, { aspectRatio: e.target.value as AspectRatio })}
                    disabled={isBusy}
                    className="h-9 min-w-[4.5rem] rounded-lg border border-neutral-200 bg-white px-2 text-xs text-neutral-600"
                    aria-label="More aspect ratios"
                  >
                    {ALL_RATIOS.filter((r) => !QUICK_RATIOS.some((q) => q.value === r.value)).map((r) => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {showSeedreamPicker && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-neutral-700">Output size</label>
                <select
                  value={generator.seedreamSize}
                  onChange={(e) => updateGenerator(generator.id, { seedreamSize: e.target.value as SeedreamImageSize })}
                  disabled={isBusy}
                  className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm text-neutral-900 outline-none focus:border-neutral-400 disabled:opacity-45"
                >
                  {SEEDREAM_SIZES.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <RunProgress status={status} candidates={generatorCandidates} />

          {generatorCandidates.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-medium text-neutral-500">Results — tap to inspect</p>
              <CandidateGrid candidates={generatorCandidates} onDeleteCandidate={onDeleteCandidate} />
            </div>
          )}

          <div className="flex flex-col gap-2 border-t border-neutral-100 pt-4 sm:flex-row">
            <button
              type="button"
              onClick={() => runGenerator(generator)}
              disabled={isBusy || !generator.prompt.trim()}
              className="min-h-[44px] flex-1 rounded-xl bg-neutral-900 text-sm font-semibold text-white transition-transform hover:bg-neutral-800 active:scale-[0.98] disabled:opacity-35"
            >
              {generator.status === "running" ? "Generating…" : "Generate image"}
            </button>
            <button
              type="button"
              onClick={() => duplicateGenerator(generator)}
              disabled={isBusy}
              className="min-h-[44px] rounded-xl border border-neutral-200 px-4 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-40"
            >
              Duplicate
            </button>
            <button
              type="button"
              onClick={() => deleteGenerator(generator.id)}
              disabled={isBusy || generators.length === 1}
              className="min-h-[44px] rounded-xl border border-red-200 px-4 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-30"
            >
              Remove
            </button>
          </div>
        </div>
      </div>
    );
  }

  function renderCollapsedCard(generator: ImageGenerator, index: number) {
    const modelIds = getGeneratorModelIds(generator);
    const badge = statusBadge(cardStatuses[generator.id], generator.status);
    const hasResults = candidates.some((c) => c.generatorId === generator.id && c.imageUrl);

    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => setActiveId(generator.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setActiveId(generator.id);
          }
        }}
        className="group flex w-full cursor-pointer items-start gap-3 rounded-xl border border-neutral-200 bg-white p-3 text-left transition-colors hover:border-neutral-300 hover:bg-neutral-50"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-xs font-semibold text-neutral-600 group-hover:bg-neutral-200">
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-neutral-900">{generator.name}</span>
            <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600">
              {modelIds.length > 1 ? `Compare ${modelIds.length}` : shortModelName(modelIds[0])}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset ${badge.cls}`}>
              {badge.label}
            </span>
            {hasResults && (
              <span className="text-[10px] font-medium text-emerald-600">Has results</span>
            )}
          </div>
          <p className="mt-1 line-clamp-2 text-xs text-neutral-500">{truncatePrompt(generator.prompt)}</p>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void runGenerator(generator);
          }}
          disabled={isBusy || !generator.prompt.trim()}
          title={!generator.prompt.trim() ? "Add a prompt to run" : "Quick generate"}
          className="shrink-0 rounded-lg border border-neutral-200 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-35"
        >
          Run
        </button>
      </div>
    );
  }

  // Cross-project style library (persisted in localStorage) — applies to the active generator.
  function renderStyleLibrary(generator: ImageGenerator) {
    return (
      <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4">
        <div className="mb-2 flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-neutral-800">Style library</p>
            <p className="text-[11px] text-neutral-500">Reusable across all your projects · applies to “{generator.name}”</p>
          </div>
          {!savingStyle && !editingStyleId && (
            <button type="button" onClick={() => { setSavingStyle(true); setStyleName(""); }} className="min-h-[34px] rounded-lg border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-100">
              + Save current as style
            </button>
          )}
        </div>

        {savingStyle && (
          <div className="mb-2 flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white p-2">
            <input
              autoFocus
              value={styleName}
              onChange={(e) => setStyleName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") saveCurrentStyle(generator); if (e.key === "Escape") setSavingStyle(false); }}
              placeholder="Style name"
              maxLength={40}
              className="h-8 flex-1 rounded-lg border border-neutral-200 px-2 text-xs outline-none focus:border-neutral-400"
            />
            <button type="button" onClick={() => saveCurrentStyle(generator)} disabled={!styleName.trim()} className="h-8 rounded-lg bg-neutral-900 px-2.5 text-xs font-medium text-white disabled:opacity-40">Save</button>
            <button type="button" onClick={() => setSavingStyle(false)} className="h-8 rounded-lg border border-neutral-200 px-2 text-xs text-neutral-500">Cancel</button>
            <span className="hidden text-[10px] text-neutral-400 sm:inline">captures output, geometry &amp; brief</span>
          </div>
        )}

        {styles.length === 0 && !savingStyle ? (
          <p className="text-[11px] text-neutral-400">Save the current output, geometry lock &amp; brief as a reusable style, then apply it in any project.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {styles.map((s) =>
              editingStyleId === s.id ? (
                <div key={s.id} className="w-full space-y-1.5 rounded-lg border border-neutral-300 bg-white p-2">
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Style name"
                    maxLength={40}
                    className="h-8 w-full rounded-lg border border-neutral-200 px-2 text-xs outline-none focus:border-neutral-400"
                  />
                  <input
                    value={editBrief}
                    onChange={(e) => setEditBrief(e.target.value)}
                    placeholder="Brief keywords, comma-separated (e.g. exposed concrete, golden hour)"
                    maxLength={200}
                    className="h-8 w-full rounded-lg border border-neutral-200 px-2 text-xs outline-none focus:border-neutral-400"
                  />
                  <label className="flex items-center gap-2 text-[11px] text-neutral-600">
                    <input type="checkbox" checked={editLock} onChange={(e) => setEditLock(e.target.checked)} className="h-3.5 w-3.5 rounded border-neutral-300 accent-neutral-900" />
                    Lock layout &amp; proportions
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <button type="button" onClick={() => saveEditStyle(generator, false)} disabled={!editName.trim()} className="h-8 rounded-lg bg-neutral-900 px-2.5 text-xs font-medium text-white disabled:opacity-40">Save</button>
                    <button type="button" onClick={() => saveEditStyle(generator, true)} disabled={!editName.trim()} title="Also overwrite the framing with the current output preset" className="h-8 rounded-lg border border-neutral-200 px-2 text-xs text-neutral-700 hover:bg-neutral-50 disabled:opacity-40">Save + update framing</button>
                    <button type="button" onClick={() => setEditingStyleId(null)} className="h-8 rounded-lg border border-neutral-200 px-2 text-xs text-neutral-500">Cancel</button>
                  </div>
                </div>
              ) : (
                <span key={s.id} className="group inline-flex items-center overflow-hidden rounded-lg border border-neutral-200 bg-white">
                  <button type="button" disabled={isBusy} onClick={() => applyStyle(generator, s)} title={styleBrief(s).length ? `Apply · ${styleBrief(s).join(", ")}` : "Apply style"} className="min-h-[32px] px-2.5 text-[11px] font-medium text-neutral-700 hover:bg-neutral-900 hover:text-white disabled:opacity-50">
                    {s.name}
                  </button>
                  <button type="button" onClick={() => startEditStyle(s)} aria-label={`Edit ${s.name}`} title="Edit" className="px-1 text-[11px] text-neutral-300 hover:text-neutral-700">✎</button>
                  <button type="button" onClick={() => persist(removeStyle(styles, s.id))} aria-label={`Delete ${s.name}`} title="Delete" className="px-1.5 text-[11px] text-neutral-300 hover:text-red-500">✕</button>
                </span>
              ),
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header + batch actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-neutral-900">Image generators</h2>
          <p className="mt-1 text-sm text-neutral-500">{workflowHint}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-600">
            ≈ ${estimatedCost.toFixed(2)} total
          </span>
          <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-600">
            {readyCount}/{generators.length} ready
          </span>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => addGenerator()}
          disabled={isBusy}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-40"
        >
          <span className="text-lg leading-none">+</span> New generator
        </button>
        <button
          type="button"
          onClick={runAllGenerators}
          disabled={isBusy || readyCount === 0}
          className="inline-flex min-h-[40px] items-center rounded-xl bg-neutral-900 px-4 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-35"
        >
          {runningAll ? "Running all…" : `Generate all (${readyCount})`}
        </button>
        {currentPrompt && (
          <button
            type="button"
            onClick={() => addGenerator(currentPrompt, suggestedModelId ?? undefined)}
            disabled={isBusy}
            className="inline-flex min-h-[40px] items-center rounded-xl border border-cyan-200 bg-cyan-50 px-4 text-sm font-medium text-cyan-800 hover:bg-cyan-100 disabled:opacity-40"
          >
            Branch from current prompt
          </button>
        )}
      </div>

      {batchError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <p className="font-medium">Daily budget would be exceeded</p>
          <p className="mt-1 text-xs text-red-600">
            Remove {batchError.overBudgetCardIds.length} generator(s) or wait until tomorrow.
          </p>
        </div>
      )}

      {/* Generator list — one expanded, rest collapsed */}
      <div className="space-y-2">
        {generators.map((generator, index) =>
          generator.id === resolvedActiveId
            ? <div key={generator.id}>{renderExpandedCard(generator)}</div>
            : <div key={generator.id}>{renderCollapsedCard(generator, index)}</div>,
        )}
      </div>

      {generators.length > 1 && (
        <p className="text-center text-[11px] text-neutral-400">
          Tap a collapsed card to edit it · Use Run for a quick generate without opening
        </p>
      )}

      {activeGenerator && renderStyleLibrary(activeGenerator)}
    </div>
  );
}
