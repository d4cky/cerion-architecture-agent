"use client";

import { useMemo, useState } from "react";
import { ALL_ADAPTERS, estimateLoopCost } from "@/lib/engine/adapters";
import type { AspectRatio, InputType, Mode, Resolution, SeedreamImageSize } from "@/lib/engine/types";
import type { LiveCandidate, LoopStatus } from "@/hooks/useGenerateLoop";
import { runBatch, BatchOverBudget } from "@/lib/board/runner";
import type { CardStatus } from "@/lib/board/runner";
import { CandidateGrid } from "./CandidateGrid";

// All accepted values per fal.ai schema
const NANO_RATIOS: { value: AspectRatio; label: string }[] = [
  { value: "auto",  label: "Auto" },
  { value: "1:1",   label: "1:1 — Square" },
  { value: "5:4",   label: "5:4" },
  { value: "4:5",   label: "4:5" },
  { value: "4:3",   label: "4:3 — Landscape" },
  { value: "3:4",   label: "3:4 — Portrait" },
  { value: "3:2",   label: "3:2 — Landscape" },
  { value: "2:3",   label: "2:3 — Portrait" },
  { value: "16:9",  label: "16:9 — Wide" },
  { value: "9:16",  label: "9:16 — Tall" },
  { value: "21:9",  label: "21:9 — Ultrawide" },
];

const SEEDREAM_SIZES: { value: SeedreamImageSize; label: string }[] = [
  { value: "square_hd",    label: "Square HD — 1:1" },
  { value: "square",       label: "Square — 1:1" },
  { value: "portrait_4_3", label: "Portrait 3:4" },
  { value: "portrait_16_9",label: "Portrait 9:16" },
  { value: "landscape_4_3",label: "Landscape 4:3" },
  { value: "landscape_16_9",label: "Landscape 16:9" },
  { value: "auto_2K",      label: "Auto 2K" },
  { value: "auto_4K",      label: "Auto 4K" },
];

export interface StudioGenerateOptions {
  mode?: Mode;
  aspectRatio?: AspectRatio;
  seedreamSize?: SeedreamImageSize;
  models?: string[];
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
  modelId: string;
  aspectRatio: AspectRatio;
  seedreamSize: SeedreamImageSize;
  compareModels: boolean;
  status: GeneratorStatus;
}

// Reverse map so Nano gets the matching aspect_ratio when compare mode is on.
const SEEDREAM_TO_ASPECT: Partial<Record<SeedreamImageSize, AspectRatio>> = {
  square_hd:     "1:1",
  square:        "1:1",
  portrait_4_3:  "3:4",
  portrait_16_9: "9:16",
  landscape_4_3: "4:3",
  landscape_16_9:"16:9",
  auto_2K:       "auto",
  auto_4K:       "auto",
};

function modelLabel(id: string) {
  if (id.includes("seedream")) return "Seedream 4.5";
  if (id.includes("nano-banana-pro")) return "Nano Banana Pro";
  if (id.includes("ideogram")) return "Ideogram v2";
  return id.split("/").pop() ?? id;
}

function isNano(id: string) { return id.includes("nano-banana-pro"); }
function isSeedream(id: string) { return id.includes("seedream"); }
function isIdeogram(id: string) { return id.includes("ideogram"); }

function formatSeconds(ms?: number) {
  if (ms === undefined) return "";
  return `${Math.max(0, Math.round(ms / 1000))}s`;
}

function queueLabel(c: LiveCandidate): string {
  if (c.queueStatus === "IN_QUEUE")
    return c.queuePosition !== undefined ? `queue #${c.queuePosition}` : "in queue…";
  if (c.queueStatus === "IN_PROGRESS") return "generating…";
  return "";
}

function ProgressLog({ status, candidates }: { status: LoopStatus; candidates: LiveCandidate[] }) {
  const show = status === "generating" || status === "done" || status === "error" || candidates.length > 0;
  if (!show) return null;

  const pending = candidates.filter((c) => c.queueStatus && !c.imageUrl);
  const done = candidates.filter((c) => c.imageUrl);

  return (
    <div className="rounded-xl border border-white/10 bg-black/30 p-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-white/45">Run log</p>
        {status === "generating" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />}
      </div>
      <ol className="space-y-1.5 text-xs text-white/65">
        {pending.map((c) => (
          <li key={`${c.id}-queue`} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-1 w-1 animate-pulse rounded-full bg-amber-400" />
              {modelLabel(c.modelId)}
            </span>
            <span className="text-amber-300/80">{queueLabel(c)}</span>
          </li>
        ))}
        {done.map((c) => (
          <li key={`${c.id}-returned`} className="flex items-center justify-between gap-3">
            <span>{modelLabel(c.modelId)} returned</span>
            <span className="text-white/35">{formatSeconds(c.returnedAtMs)}</span>
          </li>
        ))}
        {candidates.filter((c) => c.score !== undefined).map((c) => (
          <li key={`${c.id}-qc`} className="flex items-center justify-between gap-3">
            <span>QC {c.score!.toFixed(2)}</span>
            <span className="text-white/35">{formatSeconds(c.gradedAtMs)}</span>
          </li>
        ))}
        {status === "done" && <li className="text-emerald-300">done</li>}
        {status === "error" && <li className="text-red-300">stopped</li>}
      </ol>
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
  onDeleteCandidate,
  onSubmit,
}: {
  disabled: boolean;
  inputKind: InputType;
  /** True once the current version has a generated image — switches available models. */
  hasSourceImage?: boolean;
  candidates: LiveCandidate[];
  status: LoopStatus;
  currentPrompt?: string | null;
  onDeleteCandidate?: (id: string) => void;
  onSubmit: (instruction: string, opts: StudioGenerateOptions) => Promise<unknown> | unknown;
}) {
  const supportedModels = useMemo(
    () => ALL_ADAPTERS.filter((a) => a.supports(inputKind, hasSourceImage ?? false)),
    [inputKind, hasSourceImage],
  );
  // Prefer Ideogram for initial text-to-image (no source), Seedream for everything else.
  const defaultModel = supportedModels.find((a) =>
    inputKind === "text_to_image" && !hasSourceImage ? a.id.includes("ideogram") : isSeedream(a.id),
  ) ?? supportedModels[0];

  const makeGenerator = (index: number, prompt = ""): ImageGenerator => ({
    id: `generator-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: `Image ${index}`,
    prompt,
    modelId: defaultModel?.id ?? "",
    aspectRatio: "auto",
    seedreamSize: "square_hd",
    compareModels: false,
    status: "idle",
  });

  const [generators, setGenerators] = useState<ImageGenerator[]>(() => [makeGenerator(1)]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const [cardStatuses, setCardStatuses] = useState<Record<string, CardStatus>>({});
  const [batchError, setBatchError] = useState<BatchOverBudget | null>(null);
  const activeGenerator = generators.find((g) => g.id === activeId) ?? generators[0];
  // If a generator still holds a model that's no longer eligible (e.g. Ideogram after
  // the first text-to-image generation), fall back to the current default silently.
  const resolveModelId = (generator: ImageGenerator) =>
    supportedModels.some((m) => m.id === generator.modelId)
      ? generator.modelId
      : (defaultModel?.id ?? "");

  const getGeneratorModelIds = (generator: ImageGenerator) =>
    generator.compareModels ? supportedModels.map((m) => m.id) : [resolveModelId(generator)].filter(Boolean);
  const estimatedCost = generators.reduce((sum, generator) => {
    const modelIdsForGenerator = getGeneratorModelIds(generator);
    return sum + estimateLoopCost({ modelIds: modelIdsForGenerator, resolution: "draft" as Resolution });
  }, 0);
  const readyCount = generators.filter((g) => g.prompt.trim()).length;
  const compareCount = generators.filter((g) => g.compareModels).length;
  const isGenerating = status === "generating";
  const isBusy = disabled || runningAll;

  function updateGenerator(id: string, patch: Partial<ImageGenerator>) {
    setGenerators((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function addGenerator(prompt = "") {
    const next = makeGenerator(generators.length + 1, prompt);
    setGenerators((prev) => [...prev, next]);
    setActiveId(next.id);
  }

  function duplicateGenerator(generator: ImageGenerator) {
    const next = {
      ...generator,
      id: `generator-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name: `${generator.name} copy`,
      status: "idle" as GeneratorStatus,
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
    const prompt = generator.prompt.trim();
    if (!prompt || (isBusy && !opts.fromBoardRun)) return;
    const modelIds = generator.compareModels
      ? supportedModels.map((m) => m.id)
      : [resolveModelId(generator)].filter(Boolean);
    if (modelIds.length === 0) return;

    setActiveId(generator.id);
    updateGenerator(generator.id, { status: "running" });
    try {
      // In compare mode both Nano and Seedream run. Nano uses aspectRatio, Seedream uses
      // seedreamSize. Derive aspectRatio from the Seedream preset so they output the same framing.
      const effectiveAspectRatio = generator.compareModels
        ? (SEEDREAM_TO_ASPECT[generator.seedreamSize] ?? generator.aspectRatio)
        : generator.aspectRatio;
      const result = await onSubmit(prompt, {
        mode: generator.compareModels ? "quality" : "cost",
        aspectRatio: effectiveAspectRatio,
        seedreamSize: generator.seedreamSize,
        models: modelIds,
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
          const effectiveAspectRatio = g.compareModels
            ? (SEEDREAM_TO_ASPECT[g.seedreamSize] ?? g.aspectRatio)
            : g.aspectRatio;
          const result = await onSubmit(g.prompt.trim(), {
            mode: g.compareModels ? "quality" : "cost",
            aspectRatio: effectiveAspectRatio,
            seedreamSize: g.seedreamSize,
            models: spec.modelIds,
            generatorId: g.id,
            batchId,
            generatorLabel: g.name,
          });
          updateGenerator(g.id, { status: result === null ? "error" : "done" });
        },
        ({ cardId, status }) => {
          setCardStatuses((prev) => ({ ...prev, [cardId]: status }));
          if (status === "queued" || status === "generating") {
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

  return (
    <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4 text-white shadow-xl shadow-black/10 sm:p-5">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold">Generator board</p>
          <p className="mt-0.5 text-xs text-white/40">One card = one image generator</p>
        </div>
        <div className="shrink-0 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-right">
          <p className="text-[9px] uppercase tracking-[0.14em] text-white/30">total est.</p>
          <p className="text-xs font-semibold text-white/70">≈ ${estimatedCost.toFixed(2)}</p>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
          <p className="text-[9px] uppercase tracking-[0.14em] text-white/30">cards</p>
          <p className="mt-0.5 text-sm font-semibold text-white/80">{generators.length}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
          <p className="text-[9px] uppercase tracking-[0.14em] text-white/30">ready</p>
          <p className="mt-0.5 text-sm font-semibold text-white/80">{readyCount}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
          <p className="text-[9px] uppercase tracking-[0.14em] text-white/30">compare</p>
          <p className="mt-0.5 text-sm font-semibold text-white/80">{compareCount}</p>
        </div>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => addGenerator()}
          disabled={isBusy}
          className="h-10 rounded-xl border border-white/10 bg-white/[0.04] text-sm font-medium text-white/80 hover:bg-white/[0.08] disabled:opacity-40"
        >
          + Add generator
        </button>
        <button
          type="button"
          onClick={runAllGenerators}
          disabled={isBusy || generators.every((g) => !g.prompt.trim())}
          className="h-10 rounded-xl bg-white text-sm font-semibold text-neutral-950 active:scale-[0.98] disabled:opacity-35"
        >
          {runningAll ? "Running board..." : "Generate all"}
        </button>
      </div>

      {batchError && (
        <div className="mb-3 rounded-xl border border-red-400/30 bg-red-400/10 p-3 text-xs text-red-200">
          <p className="font-medium">Budget limit — reduce {batchError.overBudgetCardIds.length} card(s)</p>
          <p className="mt-1 text-red-300/70">
            Batch ≈${batchError.batchEstimate.toFixed(2)} · spent today ${batchError.todaySpend.toFixed(2)} · cap ${batchError.cap.toFixed(2)}
          </p>
        </div>
      )}

      {currentPrompt && (
        <button
          type="button"
          onClick={() => addGenerator(currentPrompt)}
          disabled={isBusy}
          className="mb-3 h-9 w-full rounded-xl border border-cyan-400/20 bg-cyan-400/10 text-xs font-medium text-cyan-200 hover:bg-cyan-400/15 disabled:opacity-40"
        >
          + New generator from current prompt
        </button>
      )}

      <div className="mt-5 grid gap-3">
        <ProgressLog
          status={status}
          candidates={candidates.filter((c) => c.generatorId === activeGenerator?.id)}
        />
        {!candidates.some((c) => c.generatorId === activeGenerator?.id) && !isGenerating && (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs text-white/40">
            Select a generator card below, write a prompt, then generate. Results stay attached to their card.
          </div>
        )}
      </div>

      <div className="mt-5 grid gap-4">
        {generators.map((generator, index) => {
          const isActive = generator.id === activeGenerator?.id;
          const effectiveModelId = resolveModelId(generator);
          const generatorModelIds = getGeneratorModelIds(generator);
          const generatorCost = estimateLoopCost({ modelIds: generatorModelIds, resolution: "draft" });
          // Ideogram has its own aspect ratio mapping — use the Nano picker for it too
          // since both accept our AspectRatio values (we map to Ideogram's internally).
          const showNanoPicker = !generator.compareModels && (isNano(effectiveModelId) || isIdeogram(effectiveModelId));
          const showSeedreamPicker = !generator.compareModels && isSeedream(effectiveModelId);

          return (
            <div
              key={generator.id}
              className={`rounded-2xl border p-4 transition-colors ${
                isActive ? "border-cyan-400/40 bg-cyan-400/5" : "border-white/10 bg-white/[0.03]"
              }`}
            >
              <div className="mb-4 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setActiveId(generator.id)}
                  className="min-w-0 text-left text-sm font-semibold text-white"
                >
                  {generator.name || `Image ${index + 1}`}
                </button>
                <span className={`rounded-full px-2 py-0.5 text-[10px] ${
                  cardStatuses[generator.id] === "queued"     ? "bg-amber-400/20 text-amber-200" :
                  cardStatuses[generator.id] === "generating" ? "bg-cyan-400/20 text-cyan-200 animate-pulse" :
                  cardStatuses[generator.id] === "done"       ? "bg-emerald-400/20 text-emerald-200" :
                  cardStatuses[generator.id] === "failed"     ? "bg-red-400/20 text-red-200" :
                  "bg-white/5 text-white/45"
                }`}>
                  {cardStatuses[generator.id] ?? generator.status}
                </span>
              </div>

              <div className="grid gap-4">
                <section className="grid gap-2">
                  <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/35">
                    1. Prompt
                  </p>
                  <textarea
                    value={generator.prompt}
                    onChange={(e) => updateGenerator(generator.id, { prompt: e.target.value })}
                    disabled={isBusy}
                    rows={6}
                    placeholder="Describe this image generator in detail..."
                    className="max-h-72 min-h-32 w-full resize-y rounded-xl border border-white/10 bg-neutral-900 px-3 py-2 text-xs leading-relaxed text-white outline-none placeholder:text-white/25 focus:border-white/25 disabled:opacity-50"
                  />
                </section>

                <section className="grid gap-2">
                  <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/35">
                    2. Model & output
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <select
                      value={effectiveModelId}
                      onChange={(e) => updateGenerator(generator.id, { modelId: e.target.value })}
                      disabled={isBusy || generator.compareModels}
                      className="h-10 rounded-xl border border-white/10 bg-neutral-900 px-3 text-xs text-white outline-none disabled:opacity-45"
                    >
                      {supportedModels.map((m) => (
                        <option key={m.id} value={m.id}>{modelLabel(m.id)}</option>
                      ))}
                    </select>
                    {showNanoPicker ? (
                      <select
                        value={generator.aspectRatio}
                        onChange={(e) => updateGenerator(generator.id, { aspectRatio: e.target.value as AspectRatio })}
                        disabled={isBusy}
                        className="h-10 rounded-xl border border-white/10 bg-neutral-900 px-3 text-xs text-white outline-none disabled:opacity-45"
                      >
                        {NANO_RATIOS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                      </select>
                    ) : showSeedreamPicker ? (
                      <select
                        value={generator.seedreamSize}
                        onChange={(e) => updateGenerator(generator.id, { seedreamSize: e.target.value as SeedreamImageSize })}
                        disabled={isBusy}
                        className="h-10 rounded-xl border border-white/10 bg-neutral-900 px-3 text-xs text-white outline-none disabled:opacity-45"
                      >
                        {SEEDREAM_SIZES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => updateGenerator(generator.id, { compareModels: !generator.compareModels })}
                    disabled={isBusy}
                    className="flex h-9 w-full items-center justify-between rounded-xl border border-white/10 px-3 text-xs text-white/70 disabled:opacity-45"
                  >
                    <span>Compare models</span>
                    <span className={generator.compareModels ? "text-emerald-300" : "text-white/35"}>
                      {generator.compareModels ? "ON" : "OFF"}
                    </span>
                  </button>
                </section>

                {candidates.some((c) => c.generatorId === generator.id) && (
                  <section className="grid gap-2 [&_p]:text-white/45 [&_span]:text-white/70">
                    <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/35">
                      3. QC results
                    </p>
                    <CandidateGrid
                      candidates={candidates.filter((c) => c.generatorId === generator.id)}
                      onDeleteCandidate={onDeleteCandidate}
                    />
                  </section>
                )}

                <section className="grid gap-2">
                  <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/35">
                    4. Actions
                  </p>
                  <div className="grid grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={() => runGenerator(generator)}
                      disabled={isBusy || !generator.prompt.trim()}
                      className="col-span-2 h-10 rounded-xl bg-white text-xs font-semibold text-neutral-950 disabled:opacity-35"
                    >
                      {generator.status === "running" ? "Running..." : "Generate"}
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicateGenerator(generator)}
                      disabled={isBusy}
                      className="h-10 rounded-xl border border-white/10 text-xs text-white/70 hover:bg-white/10 disabled:opacity-40"
                    >
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteGenerator(generator.id)}
                      disabled={isBusy || generators.length === 1}
                      className="h-10 rounded-xl border border-red-400/20 text-xs text-red-200 hover:bg-red-400/10 disabled:opacity-30"
                    >
                      Del
                    </button>
                  </div>

                  <p className="text-[10px] text-white/35">
                    ≈ ${generatorCost.toFixed(2)} · {generator.compareModels ? `${generatorModelIds.length} models` : modelLabel(effectiveModelId)}
                  </p>
                </section>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
