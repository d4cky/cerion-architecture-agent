"use client";

import { estimateLoopCost } from "@/lib/engine/adapters";
import { isIncludedTool } from "@/lib/engine/models/registry";
import { includedPriceNote } from "@/lib/usage/status";
import { OUTPUT_PRESETS, activeOutputPresetId } from "@/lib/studio/outputPresets";
import { BRIEF_CHIP_GROUPS, composeBrief } from "@/lib/studio/briefChips";
import { composeInstruction } from "@/lib/engine/composeInstruction";
import { shortModelName } from "@/lib/ui/modelLabel";
import { statusBadge, type ImageGenerator } from "@/lib/studio/generatorCard";
import { controlsFor } from "@/lib/studio/modelPicker";
import type { LiveCandidate, LoopStatus } from "@/lib/studio/generateLoopLogic";
import type { CardStatus } from "@/lib/board/runner";
import type { AspectRatio, InputType, SeedreamImageSize } from "@/lib/engine/types";
import { CandidateGrid } from "../CandidateGrid";
import { RunProgress } from "./RunProgress";

const PREDEFINED_BRIEF = new Set(BRIEF_CHIP_GROUPS.flatMap((g) => g.options.map((o) => o.toLowerCase())));

const QUICK_RATIOS: { value: AspectRatio; label: string }[] = [
  { value: "1:1", label: "1:1" },
  { value: "16:9", label: "16:9" },
  { value: "9:16", label: "9:16" },
  { value: "4:3", label: "4:3" },
  { value: "3:2", label: "3:2" },
];

const ALL_RATIOS: { value: AspectRatio; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "1:1", label: "1:1" },
  { value: "16:9", label: "16:9" },
  { value: "9:16", label: "9:16" },
  { value: "4:3", label: "4:3" },
  { value: "3:4", label: "3:4" },
  { value: "3:2", label: "3:2" },
  { value: "2:3", label: "2:3" },
  { value: "21:9", label: "21:9" },
  { value: "5:4", label: "5:4" },
  { value: "4:5", label: "4:5" },
];

const SEEDREAM_SIZES: { value: SeedreamImageSize; label: string }[] = [
  { value: "landscape_16_9", label: "Landscape 16:9 (2K)" },
  { value: "landscape_4_3", label: "Landscape 4:3 (2K)" },
  { value: "square_hd", label: "Square (2K)" },
  { value: "portrait_4_3", label: "Portrait 3:4 (2K)" },
  { value: "portrait_16_9", label: "Portrait 9:16 (2K)" },
  { value: "auto_2K", label: "Auto 2K (match input)" },
  { value: "auto_4K", label: "Auto 4K (match input)" },
];

export interface GeneratorCardProps {
  generator: ImageGenerator;
  /** Selected models already filtered to the current mode (never empty). */
  modelIds: string[];
  supportedModels: { id: string }[];
  /** Pinned models this workflow can't run — named so the swap isn't silent. */
  droppedModels: string[];
  candidates: LiveCandidate[];
  status: LoopStatus;
  cardStatus?: CardStatus;
  inputKind: InputType;
  isBusy: boolean;
  /** Today's budget can't admit a run (server-computed usage). Only the Generate action is disabled. */
  runBlocked?: boolean;
  /** Plan-included runs left today (null = unlimited, 0 = none/unknown). */
  includedLeft?: number | null;
  canDelete: boolean;
  showGeometryLock: boolean;
  geometryLock: boolean;
  useCompiler: boolean;
  bestOf: boolean;
  briefOpen: boolean;
  keywordDraft: string;
  enhancing: boolean;
  enhanceNote: string | null;
  uploadingRef: boolean;
  refError: string | null;
  copied: boolean;
  onUpdate: (patch: Partial<ImageGenerator>) => void;
  onToggleModel: (modelId: string) => void;
  onRun: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onEnhance: () => void;
  onToggleBriefOpen: () => void;
  onToggleBriefPhrase: (phrase: string) => void;
  onKeywordDraftChange: (draft: string) => void;
  onAddKeyword: () => void;
  onGeometryLockChange: (locked: boolean) => void;
  onUseCompilerChange: (on: boolean) => void;
  onBestOfChange: (on: boolean) => void;
  onAddReferenceImages: (files: FileList | null) => void;
  onRemoveReferenceImage: (url: string) => void;
  onCopyPrompt: (text: string) => void;
  onDeleteCandidate?: (id: string) => void;
}

/** The expanded generator card: prompt + brief, output, models and run actions. */
export function GeneratorCard({
  generator,
  modelIds,
  supportedModels,
  droppedModels,
  candidates,
  status,
  cardStatus,
  inputKind,
  isBusy,
  runBlocked = false,
  canDelete,
  showGeometryLock,
  geometryLock,
  useCompiler,
  bestOf,
  briefOpen,
  keywordDraft,
  includedLeft = 0,
  enhancing,
  enhanceNote,
  uploadingRef,
  refError,
  copied,
  onUpdate,
  onToggleModel,
  onRun,
  onDuplicate,
  onDelete,
  onEnhance,
  onToggleBriefOpen,
  onToggleBriefPhrase,
  onKeywordDraftChange,
  onAddKeyword,
  onGeometryLockChange,
  onUseCompilerChange,
  onBestOfChange,
  onAddReferenceImages,
  onRemoveReferenceImage,
  onCopyPrompt,
  onDeleteCandidate,
}: GeneratorCardProps) {
  const effectiveModelId = modelIds[0];
  const comparing = modelIds.length > 1;
  const generatorCost = estimateLoopCost({ modelIds, resolution: "draft" });
  // Structural models and masked fill run on the plan's included allowance while it lasts.
  const onPlan = modelIds.length > 0 && modelIds.every(isIncludedTool);
  const priceLine = onPlan ? includedPriceNote(includedLeft, generatorCost) : `≈ $${generatorCost.toFixed(2)} per run`;
  // Which secondary pickers this selection exposes comes from the model registry, not from
  // sniffing the id — so a new model brings its own controls with it.
  const controls = controlsFor(modelIds);
  const showNanoPicker = controls.includes("aspectRatio");
  const showSeedreamPicker = controls.includes("seedreamSize");
  // The lead model's own sizing, ignoring how many models are selected: while comparing,
  // buildSubmitOptions derives one shared framing from seedreamSize, so the preset highlight
  // must follow the lead model even though its picker is hidden.
  const seedreamSizing = controlsFor([effectiveModelId]).includes("seedreamSize");
  const badge = statusBadge(cardStatus, generator.status);

  return (
    <div className="overflow-hidden rounded-2xl border-2 border-neutral-900 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-neutral-100 bg-neutral-50 px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-neutral-900">{generator.name}</p>
          <p className="text-[11px] text-neutral-500">{priceLine}</p>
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
            onChange={(e) => onUpdate({ prompt: e.target.value })}
            disabled={isBusy}
            rows={5}
            placeholder="e.g. Modern glass tower at golden hour, warm marble lobby, soft overcast light…"
            className="w-full resize-y rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm leading-relaxed text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-neutral-400 focus:ring-2 focus:ring-neutral-900/5 disabled:opacity-50"
          />

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              onClick={onEnhance}
              disabled={isBusy || enhancing || !generator.prompt.trim()}
              title="Rewrite your prompt into a richer, model-ready version"
              className="inline-flex items-center gap-1 rounded-lg border border-cerion-accent/40 px-2.5 py-1 text-[11px] font-medium text-cerion-accent transition-colors hover:bg-cerion-accent/10 disabled:opacity-40"
            >
              {enhancing ? "Enhancing…" : "✨ Enhance prompt"}
            </button>
            <button
              type="button"
              onClick={onToggleBriefOpen}
              className="text-[11px] font-medium text-neutral-500 underline-offset-2 hover:text-neutral-800 hover:underline"
            >
              {briefOpen ? "Hide" : "Add"} brief details (material, light, camera…)
              {generator.brief.length > 0 && <span className="text-neutral-900"> · {generator.brief.length} selected</span>}
            </button>
            {enhanceNote && <span className="text-[11px] text-neutral-400">{enhanceNote}</span>}
          </div>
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
                          onClick={() => onToggleBriefPhrase(phrase)}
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
                      <button type="button" onClick={() => onToggleBriefPhrase(tag)} aria-label={`Remove ${tag}`} className="text-white/60 hover:text-white">✕</button>
                    </span>
                  ))}
                  <input
                    value={keywordDraft}
                    onChange={(e) => onKeywordDraftChange(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onAddKeyword(); } }}
                    disabled={isBusy}
                    placeholder="add keyword + Enter"
                    maxLength={40}
                    className="h-8 min-w-[10rem] flex-1 rounded-lg border border-neutral-200 bg-white px-2 text-[11px] outline-none focus:border-neutral-400"
                  />
                  <button type="button" onClick={onAddKeyword} disabled={isBusy || !keywordDraft.trim()} className="h-8 rounded-lg border border-neutral-200 px-2.5 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-40">Add</button>
                </div>
              </div>
            </div>
          )}
          {showGeometryLock && (
            <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-neutral-600">
              <input
                type="checkbox"
                checked={geometryLock}
                onChange={(e) => onGeometryLockChange(e.target.checked)}
                disabled={isBusy}
                className="h-4 w-4 rounded border-neutral-300 accent-neutral-900"
              />
              <span className="font-medium">Lock layout &amp; proportions</span>
              <span className="text-neutral-400">— keep the building&apos;s geometry, change only what you describe</span>
            </label>
          )}
          <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-neutral-600">
            <input
              type="checkbox"
              checked={useCompiler}
              onChange={(e) => onUseCompilerChange(e.target.checked)}
              disabled={isBusy}
              className="h-4 w-4 rounded border-neutral-300 accent-neutral-900"
            />
            <span className="font-medium">Parametric compiler</span>
            <span className="text-neutral-400">— translate your words into precise material, lighting &amp; camera specs</span>
          </label>

          {/* Reference styles — images the model draws materials/objects/look from. */}
          <div className="mt-2">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-neutral-700">
                Reference styles
                {generator.referenceImages.length > 0 && (
                  <span className="text-neutral-400"> · {generator.referenceImages.length} attached</span>
                )}
              </label>
              <label className={`cursor-pointer rounded-lg border border-neutral-200 px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100 ${isBusy || uploadingRef ? "pointer-events-none opacity-40" : ""}`}>
                {uploadingRef ? "Uploading…" : "+ Add images"}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  disabled={isBusy || uploadingRef}
                  onChange={(e) => { onAddReferenceImages(e.target.files); e.target.value = ""; }}
                />
              </label>
            </div>
            {generator.referenceImages.length === 0 ? (
              <p className="text-[11px] leading-relaxed text-neutral-400">
                Attach photos of a chair, material or look — the model uses them as visual references alongside your prompt.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {generator.referenceImages.map((ref) => (
                  <div key={ref.url} className="group relative h-14 w-14 overflow-hidden rounded-lg border border-neutral-200">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={ref.url} alt={ref.name} title={ref.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => onRemoveReferenceImage(ref.url)}
                      disabled={isBusy}
                      aria-label={`Remove ${ref.name}`}
                      className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/60 text-[10px] text-white opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
            {refError && <p className="mt-1 text-[11px] text-red-600">{refError}</p>}
          </div>

          {(generator.prompt.trim() || generator.brief.length > 0) && (() => {
            const finalPrompt = composeInstruction(
              inputKind,
              composeBrief(generator.prompt, generator.brief),
              showGeometryLock ? geometryLock : true,
            );
            return (
              <div className="mt-2 rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-2">
                <div className="mb-0.5 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-neutral-400">Final prompt sent</p>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] tabular-nums text-neutral-400">{finalPrompt.length} chars</span>
                    <button
                      type="button"
                      onClick={() => onCopyPrompt(finalPrompt)}
                      className="text-[10px] font-medium text-neutral-500 hover:text-neutral-800 hover:underline"
                    >
                      {copied ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>
                <p className="whitespace-pre-line break-words text-[11px] leading-relaxed text-neutral-600">{finalPrompt || "—"}</p>
                {generator.referenceImages.length > 0 && (
                  <p className="mt-1 text-[10px] text-neutral-400">
                    + {generator.referenceImages.length} reference image{generator.referenceImages.length > 1 ? "s" : ""} attached
                  </p>
                )}
              </div>
            );
          })()}
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-neutral-700">Output</label>
          <div className="flex flex-wrap gap-1.5">
            {OUTPUT_PRESETS.map((p) => {
              const active = activeOutputPresetId(seedreamSizing, generator.aspectRatio, generator.seedreamSize) === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  title={p.hint}
                  disabled={isBusy}
                  onClick={() => onUpdate({ aspectRatio: p.aspectRatio, seedreamSize: p.seedreamSize })}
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
              <span className="rounded-full bg-cerion-accent/10 px-2 py-0.5 text-[10px] font-semibold text-cerion-accent">
                Comparing {modelIds.length}
              </span>
            )}
          </label>
          <div className="flex flex-wrap gap-1.5">
            {supportedModels.map((m) => {
              const selected = modelIds.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={isBusy}
                  onClick={() => onToggleModel(m.id)}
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
          {comparing ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-neutral-200 p-0.5 text-[11px] font-medium">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onBestOfChange(true)}
                  className={`rounded-md px-2.5 py-1 transition-colors ${bestOf ? "bg-neutral-900 text-white" : "text-neutral-600"}`}
                >
                  Pick best
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onBestOfChange(false)}
                  className={`rounded-md px-2.5 py-1 transition-colors ${!bestOf ? "bg-neutral-900 text-white" : "text-neutral-600"}`}
                >
                  Compare
                </button>
              </div>
              <span className="text-[11px] text-neutral-400">
                {bestOf
                  ? `Runs ${modelIds.length} models in one pass, keeps the best — a single result.`
                  : `Runs ${modelIds.length} models side by side so you can compare.`}
              </span>
            </div>
          ) : (
            <p className="mt-1.5 text-[11px] text-neutral-400">
              Pick one model, or select several — we run them together and keep the best automatically.
            </p>
          )}
          {droppedModels.length > 0 && (
            <p className="mt-1.5 text-[11px] text-amber-700">
              {droppedModels.map(shortModelName).join(", ")} can&apos;t run in this workflow — using{" "}
              {modelIds.map(shortModelName).join(", ")} instead.
            </p>
          )}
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
                    onClick={() => onUpdate({ aspectRatio: r.value })}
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
                  onChange={(e) => onUpdate({ aspectRatio: e.target.value as AspectRatio })}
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
                onChange={(e) => onUpdate({ seedreamSize: e.target.value as SeedreamImageSize })}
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

        <RunProgress status={status} candidates={candidates} />

        {candidates.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-medium text-neutral-500">Results — tap to inspect</p>
            <CandidateGrid candidates={candidates} onDeleteCandidate={onDeleteCandidate} />
          </div>
        )}

        <div className="flex flex-col gap-2 border-t border-neutral-100 pt-4 sm:flex-row">
          <button
            type="button"
            onClick={onRun}
            disabled={isBusy || runBlocked || !generator.prompt.trim()}
            title={runBlocked ? "Today's budget is used up — see the usage meter" : undefined}
            className="min-h-[44px] flex-1 rounded-xl bg-neutral-900 text-sm font-semibold text-white transition-transform hover:bg-neutral-800 active:scale-[0.98] disabled:opacity-35"
          >
            {generator.status === "running" ? "Generating…" : runBlocked ? "Budget used up today" : "Generate image"}
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            disabled={isBusy}
            className="min-h-[44px] rounded-xl border border-neutral-200 px-4 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-40"
          >
            Duplicate
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={isBusy || !canDelete}
            className="min-h-[44px] rounded-xl border border-red-200 px-4 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-30"
          >
            Remove
          </button>
        </div>
      </div>
    </div>
  );
}
