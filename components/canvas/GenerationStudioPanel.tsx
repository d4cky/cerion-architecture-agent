"use client";

import { useMemo, useState } from "react";
import { ALL_ADAPTERS, estimateLoopCost } from "@/lib/engine/adapters";
import { composeInstruction } from "@/lib/engine/orchestrator";
import { nextGeneratorName } from "@/lib/studio/generatorNames";
import { shortModelName } from "@/lib/ui/modelLabel";
import type { AspectRatio, InputType, Mode, Resolution, SeedreamImageSize } from "@/lib/engine/types";
import type { LiveCandidate, LoopStatus } from "@/hooks/useGenerateLoop";
import { runBatch, BatchOverBudget } from "@/lib/board/runner";
import type { CardStatus } from "@/lib/board/runner";
import { CandidateGrid } from "./CandidateGrid";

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
  referenceImageUrls?: string[];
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
  attachments: GeneratorAttachment[];
  status: GeneratorStatus;
}

interface GeneratorAttachment {
  id: string;
  name: string;
  kind: "image" | "text";
  url?: string;
  text?: string;
}

const MAX_REQUIREMENTS_CHARS = 4000;
const RENDERS_BUCKET = "renders";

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
  onCompareCurrent,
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
  onCompareCurrent?: () => Promise<unknown> | unknown;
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
    modelId: modelId && supportedModels.some((m) => m.id === modelId) ? modelId : (defaultModel?.id ?? ""),
    aspectRatio: "16:9",
    seedreamSize: "landscape_16_9",
    attachments: [],
    status: "idle",
  });

  const [generators, setGenerators] = useState<ImageGenerator[]>(() => [
    makeGenerator(nextGeneratorName([])),
  ]);
  const [activeId, setActiveId] = useState<string | null>(() => null);
  const [runningAll, setRunningAll] = useState(false);
  const [cardStatuses, setCardStatuses] = useState<Record<string, CardStatus>>({});
  const [batchError, setBatchError] = useState<BatchOverBudget | null>(null);
  const [showPromptPreview, setShowPromptPreview] = useState(false);

  const activeGenerator = generators.find((g) => g.id === activeId) ?? generators[0];
  const resolvedActiveId = activeGenerator?.id ?? generators[0]?.id;

  const resolveModelId = (generator: ImageGenerator) =>
    supportedModels.some((m) => m.id === generator.modelId)
      ? generator.modelId
      : (defaultModel?.id ?? "");

  const getGeneratorModelIds = (generator: ImageGenerator) =>
    [resolveModelId(generator)].filter(Boolean);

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
      modelId: resolveModelId(generator),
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

  async function uploadAttachment(file: File): Promise<GeneratorAttachment> {
    if (file.type === "text/plain" || file.name.toLowerCase().endsWith(".txt")) {
      const text = (await file.text()).slice(0, MAX_REQUIREMENTS_CHARS);
      return {
        id: crypto.randomUUID(),
        name: file.name,
        kind: "text",
        text,
      };
    }

    const signRes = await fetch("/api/uploads/sign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename: file.name, contentType: file.type, size: file.size }),
    });
    if (!signRes.ok) throw new Error("attachment_sign_failed");
    const { path, token } = (await signRes.json()) as { path: string; token: string };
    const { createClient } = await import("@/lib/supabase/client");
    const supabase = createClient();
    const { error } = await supabase.storage
      .from(RENDERS_BUCKET)
      .uploadToSignedUrl(path, token, file, { contentType: file.type });
    if (error) throw new Error(error.message);

    const dlRes = await fetch("/api/uploads/signed-download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    });
    if (!dlRes.ok) throw new Error("attachment_url_failed");
    const { signedUrl } = (await dlRes.json()) as { signedUrl: string };
    return {
      id: crypto.randomUUID(),
      name: file.name,
      kind: "image",
      url: signedUrl,
    };
  }

  async function addAttachments(generatorId: string, files: FileList | null) {
    if (!files || files.length === 0) return;
    const attachments = await Promise.all(Array.from(files).map(uploadAttachment));
    updateGenerator(generatorId, {
      attachments: [
        ...(generators.find((g) => g.id === generatorId)?.attachments ?? []),
        ...attachments,
      ],
    });
  }

  function removeAttachment(generatorId: string, attachmentId: string) {
    const generator = generators.find((g) => g.id === generatorId);
    if (!generator) return;
    updateGenerator(generatorId, {
      attachments: generator.attachments.filter((a) => a.id !== attachmentId),
    });
  }

  function promptWithTextAttachments(generator: ImageGenerator) {
    const textAttachments = generator.attachments.filter((a) => a.kind === "text" && a.text);
    if (textAttachments.length === 0) return generator.prompt.trim();
    const notes = textAttachments
      .map((a) => `Requirements from ${a.name}:\n${a.text}`)
      .join("\n\n");
    return `${generator.prompt.trim()}\n\n${notes}`;
  }

  async function runGenerator(generator: ImageGenerator, opts: { fromBoardRun?: boolean } = {}) {
    // Require a typed prompt — a .txt attachment alone must never become the whole prompt.
    if (!generator.prompt.trim() || (isBusy && !opts.fromBoardRun)) return;
    const prompt = promptWithTextAttachments(generator);
    const modelIds = getGeneratorModelIds(generator);
    if (modelIds.length === 0) return;

    setActiveId(generator.id);
    updateGenerator(generator.id, { status: "running" });
    try {
      const result = await onSubmit(prompt, {
        mode: "cost",
        aspectRatio: generator.aspectRatio,
        seedreamSize: generator.seedreamSize,
        models: modelIds,
        referenceImageUrls: generator.attachments
          .filter((a) => a.kind === "image" && a.url)
          .map((a) => a.url!),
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
          const result = await onSubmit(promptWithTextAttachments(g), {
            mode: "cost",
            aspectRatio: g.aspectRatio,
            seedreamSize: g.seedreamSize,
            models: spec.modelIds,
            referenceImageUrls: g.attachments
              .filter((a) => a.kind === "image" && a.url)
              .map((a) => a.url!),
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
    const effectiveModelId = resolveModelId(generator);
    const generatorModelIds = getGeneratorModelIds(generator);
    const generatorCost = estimateLoopCost({ modelIds: generatorModelIds, resolution: "draft" });
    const showNanoPicker = isNano(effectiveModelId) || isIdeogram(effectiveModelId);
    const showSeedreamPicker = isSeedream(effectiveModelId);
    const generatorCandidates = candidates.filter((c) => c.generatorId === generator.id);
    const badge = statusBadge(cardStatuses[generator.id], generator.status);

    return (
      <div className="overflow-hidden rounded-2xl border-2 border-neutral-900 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-neutral-100 bg-neutral-50 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-neutral-900">{generator.name}</p>
            <p className="text-[11px] text-neutral-500">≈ ${generatorCost.toFixed(2)} per run</p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-700">Attachments</label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex min-h-[36px] cursor-pointer items-center rounded-lg border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-50">
                Attach image or .txt
                <input
                  type="file"
                  multiple
                  accept="image/*,.txt,text/plain"
                  disabled={isBusy}
                  onChange={(e) => {
                    void addAttachments(generator.id, e.target.files);
                    e.currentTarget.value = "";
                  }}
                  className="sr-only"
                />
              </label>
              {generator.attachments.map((attachment) => (
                <span
                  key={attachment.id}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-neutral-100 px-2.5 text-[11px] text-neutral-700"
                >
                  {attachment.kind === "image" ? "Ref" : "Txt"}: {attachment.name}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => removeAttachment(generator.id, attachment.id)}
                    className="text-neutral-400 hover:text-neutral-700"
                    aria-label={`Remove ${attachment.name}`}
                  >
                    x
                  </button>
                </span>
              ))}
            </div>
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
              onClick={() => setShowPromptPreview((v) => !v)}
              className="mt-1.5 text-[11px] font-medium text-neutral-500 underline-offset-2 hover:text-neutral-800 hover:underline"
            >
              {showPromptPreview ? "Hide" : "Preview"} exact prompt sent to model
            </button>
            {showPromptPreview && (
              <div className="mt-1.5 rounded-lg border border-neutral-200 bg-neutral-50 p-2.5">
                <p className="mb-1 text-[10px] font-medium uppercase tracking-[0.08em] text-neutral-400">
                  Prompt sent to {shortModelName(effectiveModelId)}
                </p>
                <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-neutral-700">
                  {composeInstruction(inputKind, promptWithTextAttachments(generator)) || "(empty — type a prompt above)"}
                </pre>
                {generator.attachments.some((a) => a.kind === "image" && a.url) && (
                  <p className="mt-1.5 text-[10px] text-neutral-400">
                    + {generator.attachments.filter((a) => a.kind === "image" && a.url).length} reference image(s) attached
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-neutral-700">Model</label>
              <select
                value={effectiveModelId}
                onChange={(e) => updateGenerator(generator.id, { modelId: e.target.value })}
                disabled={isBusy}
                className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm text-neutral-900 outline-none focus:border-neutral-400 disabled:opacity-45"
              >
                {supportedModels.map((m) => (
                  <option key={m.id} value={m.id}>{shortModelName(m.id)}</option>
                ))}
              </select>
            </div>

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
    const effectiveModelId = resolveModelId(generator);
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
              {shortModelName(effectiveModelId)}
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
            className="inline-flex min-h-[40px] items-center rounded-xl border border-blue-200 bg-blue-50 px-4 text-sm font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-40"
          >
            Branch from current prompt
          </button>
        )}
        {currentPrompt && onCompareCurrent && (
          <button
            type="button"
            onClick={() => { void onCompareCurrent(); }}
            disabled={isBusy}
            className="inline-flex min-h-[40px] items-center rounded-xl border border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-40"
          >
            Compare current prompt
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
    </div>
  );
}
