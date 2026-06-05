"use client";

import { useMemo, useState } from "react";
import { ALL_ADAPTERS, estimateLoopCost } from "@/lib/engine/adapters";
import type { AspectRatio, InputType, Mode, Resolution } from "@/lib/engine/types";
import type { LiveCandidate, LoopStatus } from "@/hooks/useGenerateLoop";
import { CandidateGrid } from "./CandidateGrid";

const ASPECT_RATIOS: AspectRatio[] = ["1:1", "16:9", "4:3", "3:2", "9:16"];
const MAX_CHARS = 500;

export interface StudioGenerateOptions {
  mode: Mode;
  aspectRatio: AspectRatio;
  models: string[];
}

function modelLabel(id: string) {
  if (id.includes("seedream")) return "Seedream 4.5";
  if (id.includes("nano-banana-pro")) return "Nano Banana Pro";
  return id.split("/").pop() ?? id;
}

function formatSeconds(ms?: number) {
  if (ms === undefined) return "";
  return `${Math.max(0, Math.round(ms / 1000))}s`;
}

function ProgressLog({
  status,
  candidates,
}: {
  status: LoopStatus;
  candidates: LiveCandidate[];
}) {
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
          <li key={`${c.modelId}-returned`} className="flex items-center justify-between gap-3">
            <span>{modelLabel(c.modelId)} returned</span>
            <span className="text-white/35">{formatSeconds(c.returnedAtMs)}</span>
          </li>
        ))}
        {candidates
          .filter((c) => c.score !== undefined)
          .map((c) => (
            <li key={`${c.modelId}-qc`} className="flex items-center justify-between gap-3">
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

function SingleResult({
  candidate,
  isGenerating,
}: {
  candidate?: LiveCandidate;
  isGenerating: boolean;
}) {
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
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={candidate.imageUrl} alt={modelLabel(candidate.modelId)} className="aspect-square w-full object-cover" />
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
  onSubmit,
}: {
  disabled: boolean;
  inputKind: InputType;
  candidates: LiveCandidate[];
  status: LoopStatus;
  onSubmit: (instruction: string, opts: StudioGenerateOptions) => void;
}) {
  const supportedModels = useMemo(
    () => ALL_ADAPTERS.filter((a) => a.supports(inputKind)),
    [inputKind],
  );
  const seedream = supportedModels.find((a) => a.id.includes("seedream")) ?? supportedModels[0];

  const [instruction, setInstruction] = useState("");
  const [selectedModel, setSelectedModel] = useState(seedream?.id ?? "");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("1:1");
  const [compareModels, setCompareModels] = useState(false);

  const modelIds = compareModels ? supportedModels.map((m) => m.id) : [selectedModel].filter(Boolean);
  const estimatedCost = estimateLoopCost({ modelIds, resolution: "draft" as Resolution });
  const isGenerating = status === "generating";
  const canSubmit = !disabled && instruction.trim().length > 0 && modelIds.length > 0;

  function submit() {
    if (!canSubmit) return;
    onSubmit(instruction.trim(), {
      mode: compareModels ? "quality" : "cost",
      aspectRatio,
      models: modelIds,
    });
    setInstruction("");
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
        <label className="grid gap-1.5">
          <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-white/35">Prompt</span>
          <textarea
            value={instruction}
            onChange={(e) => setInstruction(e.target.value.slice(0, MAX_CHARS))}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
            disabled={disabled}
            rows={4}
            placeholder="A warm evening kitchen render with white marble, soft reflections..."
            className="resize-none rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm leading-relaxed text-white outline-none placeholder:text-white/25 focus:border-white/25 disabled:opacity-50"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-white/35">Model</span>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              disabled={disabled || compareModels}
              className="h-10 rounded-xl border border-white/10 bg-neutral-900 px-3 text-sm text-white outline-none focus:border-white/25 disabled:opacity-45"
            >
              {supportedModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {modelLabel(m.id)}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-white/35">Ratio</span>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
              disabled={disabled}
              className="h-10 rounded-xl border border-white/10 bg-neutral-900 px-3 text-sm text-white outline-none focus:border-white/25 disabled:opacity-45"
            >
              {ASPECT_RATIOS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
        </div>

        <button
          type="button"
          onClick={() => setCompareModels((v) => !v)}
          disabled={disabled}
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
          {isGenerating && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-neutral-950/25 border-t-neutral-950" />}
          {isGenerating ? "Generating..." : compareModels ? "Generate comparisons" : "Generate image"}
        </button>
      </div>

      <div className="mt-4 grid gap-3">
        <ProgressLog status={status} candidates={candidates} />
        {compareModels ? (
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
