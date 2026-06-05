"use client";

import { useMemo, useState } from "react";
import { ALL_ADAPTERS, estimateLoopCost } from "@/lib/engine/adapters";
import type { AspectRatio, InputType, Mode, Resolution, SeedreamImageSize } from "@/lib/engine/types";
import type { LiveCandidate, LoopStatus } from "@/hooks/useGenerateLoop";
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

const MAX_CHARS = 500;

export interface StudioGenerateOptions {
  mode: Mode;
  aspectRatio?: AspectRatio;
  seedreamSize?: SeedreamImageSize;
  models: string[];
  appendResults?: boolean;
}

function modelLabel(id: string) {
  if (id.includes("seedream")) return "Seedream 4.5";
  if (id.includes("nano-banana-pro")) return "Nano Banana Pro";
  return id.split("/").pop() ?? id;
}

function isNano(id: string) { return id.includes("nano-banana-pro"); }
function isSeedream(id: string) { return id.includes("seedream"); }

function formatSeconds(ms?: number) {
  if (ms === undefined) return "";
  return `${Math.max(0, Math.round(ms / 1000))}s`;
}

function ProgressLog({ status, candidates }: { status: LoopStatus; candidates: LiveCandidate[] }) {
  const show = status === "generating" || status === "done" || status === "error" || candidates.length > 0;
  if (!show) return null;
  return (
    <div className="rounded-xl border border-white/10 bg-black/30 p-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-white/45">Run log</p>
        {status === "generating" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />}
      </div>
      <ol className="space-y-1.5 text-xs text-white/65">
        <li className="flex items-center justify-between gap-3">
          <span>+0s started</span>
          <span className="text-white/30">queued</span>
        </li>
        {candidates.map((c) => (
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

function SingleResult({ candidate, isGenerating }: { candidate?: LiveCandidate; isGenerating: boolean }) {
  const [scale, setScale] = useState(1);
  if (!candidate && !isGenerating) return null;
  return (
    <div className="overflow-hidden rounded-xl border border-white/10 bg-black/30">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-white/45">Result</p>
        {candidate?.score !== undefined && (
          <span className="rounded-full bg-emerald-400/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
            QC {candidate.score.toFixed(2)}
          </span>
        )}
      </div>
      {candidate ? (
        <div className="relative overflow-auto bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={candidate.imageUrl}
            alt={modelLabel(candidate.modelId)}
            className="aspect-square w-full object-contain transition-transform"
            style={{ transform: `scale(${scale})` }}
            draggable={false}
          />
          <div className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/55 p-1 backdrop-blur-sm">
            <button type="button" onClick={() => setScale((s) => Math.max(0.5, s - 0.25))} className="h-7 w-7 rounded-full text-xs text-white hover:bg-white/15">-</button>
            <span className="w-9 text-center text-[10px] text-white/70">{Math.round(scale * 100)}%</span>
            <button type="button" onClick={() => setScale((s) => Math.min(3, s + 0.25))} className="h-7 w-7 rounded-full text-xs text-white hover:bg-white/15">+</button>
            <button type="button" onClick={() => setScale(1)} className="rounded-full px-2 text-[10px] text-white/70 hover:bg-white/15">Fit</button>
          </div>
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-3 pb-3 pt-8 text-xs text-white/80">
            {modelLabel(candidate.modelId)}
          </div>
        </div>
      ) : (
        <div className="aspect-square animate-pulse bg-gradient-to-br from-white/5 via-white/10 to-white/5" />
      )}
    </div>
  );
}

export function GenerationStudioPanel({
  disabled,
  inputKind,
  candidates,
  status,
  currentPrompt,
  onSubmit,
}: {
  disabled: boolean;
  inputKind: InputType;
  candidates: LiveCandidate[];
  status: LoopStatus;
  currentPrompt?: string | null;
  onSubmit: (instruction: string, opts: StudioGenerateOptions) => Promise<void> | void;
}) {
  const supportedModels = useMemo(
    () => ALL_ADAPTERS.filter((a) => a.supports(inputKind)),
    [inputKind],
  );
  const defaultModel = supportedModels.find((a) => isSeedream(a.id)) ?? supportedModels[0];

  const [instruction, setInstruction] = useState("");
  const [selectedModelId, setSelectedModelId] = useState(defaultModel?.id ?? "");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("auto");
  const [seedreamSize, setSeedreamSize] = useState<SeedreamImageSize>("square_hd");
  const [compareModels, setCompareModels] = useState(false);
  const [studioMode, setStudioMode] = useState<"single" | "batch">("single");
  const [runningBatch, setRunningBatch] = useState(false);

  const modelIds = compareModels ? supportedModels.map((m) => m.id) : [selectedModelId].filter(Boolean);
  const prompts = studioMode === "batch"
    ? instruction.split("\n").map((p) => p.trim()).filter(Boolean)
    : [instruction.trim()].filter(Boolean);
  const estimatedCost = estimateLoopCost({ modelIds, resolution: "draft" as Resolution, count: Math.max(1, prompts.length) });
  const isGenerating = status === "generating";
  const isBusy = disabled || runningBatch;
  const canSubmit = !isBusy && prompts.length > 0 && modelIds.length > 0;

  // In compare mode show Seedream's size picker (richer labels); in single-model mode
  // show the picker appropriate for the selected model.
  const showSeedreamPicker = compareModels || isSeedream(selectedModelId);
  const showNanoPicker = !compareModels && isNano(selectedModelId);

  async function submit() {
    if (!canSubmit) return;
    setRunningBatch(studioMode === "batch");
    try {
      for (let i = 0; i < prompts.length; i++) {
        await onSubmit(prompts[i], {
          mode: compareModels ? "quality" : "cost",
          aspectRatio: showNanoPicker ? aspectRatio : undefined,
          seedreamSize: showSeedreamPicker ? seedreamSize : undefined,
          models: modelIds,
          appendResults: studioMode === "batch" && i > 0,
        });
      }
      setInstruction("");
    } finally {
      setRunningBatch(false);
    }
  }

  return (
    <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4 text-white shadow-xl shadow-black/10">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">Generate</p>
          <p className="mt-0.5 text-xs text-white/40">Text-to-image controls</p>
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-white/50">
          ≈ ${estimatedCost.toFixed(2)}
        </span>
      </div>

      <div className="grid gap-2">
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
          {(["single", "batch"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setStudioMode(m)}
              disabled={isBusy}
              className={`h-8 rounded-lg text-xs font-medium transition-colors ${
                studioMode === m ? "bg-white text-neutral-950" : "text-white/55 hover:bg-white/10"
              }`}
            >
              {m === "single" ? "Single prompt" : "Batch prompts"}
            </button>
          ))}
        </div>

        <label className="grid gap-1.5">
          <span className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-white/35">
              {studioMode === "batch" ? "Prompts (one per line)" : "Prompt"}
            </span>
            {currentPrompt && studioMode === "single" && (
              <button
                type="button"
                onClick={() => setInstruction(currentPrompt)}
                disabled={isBusy}
                className="text-[11px] text-cyan-300 hover:text-cyan-200 disabled:opacity-40"
              >
                Use current prompt
              </button>
            )}
          </span>
          <textarea
            value={instruction}
            onChange={(e) => setInstruction(e.target.value.slice(0, MAX_CHARS))}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); submit(); }
            }}
            disabled={isBusy}
            rows={studioMode === "batch" ? 6 : 4}
            placeholder={
              studioMode === "batch"
                ? "warm evening kitchen with marble\nminimal concrete lobby with greenery\ncozy reading nook with soft daylight"
                : "A warm evening kitchen render with white marble, soft reflections..."
            }
            className="resize-none rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm leading-relaxed text-white outline-none placeholder:text-white/25 focus:border-white/25 disabled:opacity-50"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          {/* Model picker — hidden in compare mode */}
          <label className="grid gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-white/35">Model</span>
            <select
              value={selectedModelId}
              onChange={(e) => setSelectedModelId(e.target.value)}
              disabled={isBusy || compareModels}
              className="h-10 rounded-xl border border-white/10 bg-neutral-900 px-3 text-sm text-white outline-none focus:border-white/25 disabled:opacity-45"
            >
              {supportedModels.map((m) => (
                <option key={m.id} value={m.id}>{modelLabel(m.id)}</option>
              ))}
            </select>
          </label>

          {/* Size picker — model-aware */}
          <label className="grid gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-white/35">
              {showNanoPicker ? "Ratio" : "Size"}
            </span>
            {showNanoPicker ? (
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                disabled={isBusy}
                className="h-10 rounded-xl border border-white/10 bg-neutral-900 px-3 text-sm text-white outline-none focus:border-white/25 disabled:opacity-45"
              >
                {NANO_RATIOS.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            ) : (
              <select
                value={seedreamSize}
                onChange={(e) => setSeedreamSize(e.target.value as SeedreamImageSize)}
                disabled={isBusy}
                className="h-10 rounded-xl border border-white/10 bg-neutral-900 px-3 text-sm text-white outline-none focus:border-white/25 disabled:opacity-45"
              >
                {SEEDREAM_SIZES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            )}
          </label>
        </div>

        {/* Compare toggle */}
        <button
          type="button"
          onClick={() => setCompareModels((v) => !v)}
          disabled={isBusy}
          className="flex h-10 items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 text-sm text-white/75 transition-colors hover:bg-white/[0.06] disabled:opacity-45"
        >
          <span>Compare models</span>
          <span className={`h-5 w-9 rounded-full p-0.5 transition-colors ${compareModels ? "bg-emerald-500" : "bg-white/15"}`}>
            <span className={`block h-4 w-4 rounded-full bg-white transition-transform ${compareModels ? "translate-x-4" : ""}`} />
          </span>
        </button>

        <p className="text-xs text-white/40">
          Estimated cost ≈ ${estimatedCost.toFixed(2)} · {compareModels ? `${modelIds.length} models` : modelLabel(modelIds[0] ?? "")}
        </p>

        <button
          type="button"
          disabled={!canSubmit}
          onClick={submit}
          className="mt-1 flex h-11 items-center justify-center gap-2 rounded-xl bg-white text-sm font-semibold text-neutral-950 transition-transform active:scale-[0.98] disabled:opacity-35 disabled:active:scale-100"
        >
          {(isGenerating || runningBatch) && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-neutral-950/25 border-t-neutral-950" />}
          {isGenerating || runningBatch
            ? "Generating..."
            : studioMode === "batch"
              ? `Generate ${prompts.length || ""} images`
              : compareModels
                ? "Generate comparisons"
                : "Generate image"}
        </button>
      </div>

      <div className="mt-4 grid gap-3">
        <ProgressLog status={status} candidates={candidates} />
        {compareModels || studioMode === "batch" ? (
          <div className="[&_p]:text-white/45 [&_span]:text-white/70">
            <CandidateGrid candidates={candidates} isGenerating={isGenerating} />
          </div>
        ) : (
          <SingleResult candidate={candidates[0]} isGenerating={isGenerating} />
        )}
      </div>
    </div>
  );
}
