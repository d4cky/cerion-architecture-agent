"use client";
/* eslint-disable react-hooks/set-state-in-effect -- one-time localStorage load on mount (avoids hydration mismatch) */

import { useEffect, useMemo, useState } from "react";
import { estimateLoopCost } from "@/lib/engine/adapters";
import { nextGeneratorName } from "@/lib/studio/generatorNames";
import { toggleBriefPhrase, addBriefKeyword, composeBrief } from "@/lib/studio/briefChips";
import { loadStyles, persistStyles, addStyle, removeStyle, styleModels, type SavedStyle } from "@/lib/studio/styleLibrary";
import {
  freshStyleId,
  freshGeneratorId,
  statusBadge,
  validModelIds,
  toggleModelId,
  droppedModelIds,
  buildSubmitOptions,
  type ImageGenerator,
  type StudioGenerateOptions,
} from "@/lib/studio/generatorCard";
import { defaultModelIdsFor, fallbackModelIdFor } from "@/lib/studio/modelPicker";
import { specsFor } from "@/lib/engine/models/registry";
import type { InputType, Resolution } from "@/lib/engine/types";
import type { LiveCandidate, LoopStatus } from "@/hooks/useGenerateLoop";
import { runBatch, BatchOverBudget } from "@/lib/board/runner";
import type { CardStatus } from "@/lib/board/runner";
import { uploadReferenceImage } from "@/lib/studio/uploadReference";
import { GeneratorCard } from "./studio/GeneratorCard";
import { CollapsedGeneratorCard } from "./studio/CollapsedGeneratorCard";
import { StyleLibrary } from "./studio/StyleLibrary";
import { isGenerationBlocked, useUsageStatus } from "@/hooks/useUsageStatus";
import { UsageLimitNotice } from "@/components/usage/UsageLimitNotice";
import { canRunIncluded, formatUsd, includedLeftNow, meteredCost } from "@/lib/usage/status";

// Card JSX lives in ./studio/*; the pure logic (types, model filtering, submit options) in
// lib/studio/generatorCard.ts. Re-exported so existing importers keep working.
export type { StudioGenerateOptions };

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
  // Registry-backed, so a model retired from the catalog leaves the picker automatically while
  // its spec stays behind to label and price the renders it already produced.
  const supportedModels = useMemo(
    () => specsFor(inputKind, hasSourceImage ?? false),
    [inputKind, hasSourceImage],
  );
  // Which model(s) a workflow starts with, and what to fall back to when a pinned pick can't
  // run here — both read from the model registry (lib/studio/modelPicker.ts).
  const fallbackModelId = useMemo(
    () => fallbackModelIdFor(inputKind, hasSourceImage ?? false),
    [inputKind, hasSourceImage],
  );
  const modeDefaultIds = useMemo(
    () => defaultModelIdsFor(inputKind, hasSourceImage ?? false),
    [inputKind, hasSourceImage],
  );

  const makeGenerator = (name: string, prompt = "", modelId?: string): ImageGenerator => ({
    id: freshGeneratorId(),
    name,
    prompt,
    modelIds:
      modelId && supportedModels.some((m) => m.id === modelId)
        ? [modelId]
        : modeDefaultIds.length > 0
          ? [...modeDefaultIds]
          : [fallbackModelId ?? ""].filter(Boolean),
    aspectRatio: "16:9",
    seedreamSize: "landscape_16_9",
    brief: [],
    referenceImages: [],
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
  // Parametric compiler: compile the instruction into a dense, material-specific prompt
  // before rendering. On by default — it's the spatial/material-predictability win.
  const [useCompiler, setUseCompiler] = useState(true);
  // Best-of-N: when several models are selected, auto-pick the QC winner (one perfect output)
  // instead of showing a compare grid. On by default — this is the no-loop "best result" flow.
  const [bestOf, setBestOf] = useState(true);
  const [briefOpen, setBriefOpen] = useState(false);
  const [styles, setStyles] = useState<SavedStyle[]>([]);
  const [savingStyle, setSavingStyle] = useState(false);
  const [styleName, setStyleName] = useState("");
  // Custom keyword draft for the brief, keyed by generator id.
  const [keywordDraft, setKeywordDraft] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // Reference-image upload: which generator is uploading, and the last error.
  const [uploadingRefId, setUploadingRefId] = useState<string | null>(null);
  const [refError, setRefError] = useState<string | null>(null);
  // Prompt enhancement: which generator is enhancing, and a short result note.
  const [enhancingId, setEnhancingId] = useState<string | null>(null);
  const [enhanceNote, setEnhanceNote] = useState<string | null>(null);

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

  async function addReferenceImages(generator: ImageGenerator, files: FileList | null) {
    if (!files || files.length === 0) return;
    setRefError(null);
    setUploadingRefId(generator.id);
    try {
      const uploaded = await Promise.all(
        Array.from(files).map(async (f) => ({ url: await uploadReferenceImage(f), name: f.name })),
      );
      // Read fresh state at apply-time so concurrent uploads don't clobber each other.
      setGenerators((prev) =>
        prev.map((g) => (g.id === generator.id ? { ...g, referenceImages: [...g.referenceImages, ...uploaded] } : g)),
      );
    } catch (e) {
      setRefError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploadingRefId(null);
    }
  }

  function removeReferenceImage(generator: ImageGenerator, url: string) {
    updateGenerator(generator.id, { referenceImages: generator.referenceImages.filter((r) => r.url !== url) });
  }

  async function enhancePrompt(generator: ImageGenerator) {
    if (!generator.prompt.trim() || enhancingId) return;
    setEnhancingId(generator.id);
    setEnhanceNote(null);
    try {
      const res = await fetch("/api/prompt/enhance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instruction: generator.prompt,
          inputKind,
          geometryLock: showGeometryLock ? geometryLock : false,
          brief: generator.brief,
        }),
      });
      if (!res.ok) {
        setEnhanceNote(res.status === 429 ? "Rate limited — try again shortly." : "Couldn't enhance — try again.");
        return;
      }
      const data = (await res.json()) as { enhanced: string; source: "llm" | "fallback" };
      updateGenerator(generator.id, { prompt: data.enhanced });
      setEnhanceNote(data.source === "fallback" ? "Enhanced offline (Gemini unavailable)" : "Prompt enhanced ✓");
    } catch {
      setEnhanceNote("Couldn't enhance — try again.");
    } finally {
      setEnhancingId(null);
    }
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
      modelIds: [...getGeneratorModelIds(generator)],
    }));
    setStyleName("");
    setSavingStyle(false);
  }

  // A style is a generation preset: set framing, geometry and the model(s). It never
  // touches the prompt/brief — that stays the user's.
  function applyStyle(generator: ImageGenerator, style: SavedStyle) {
    const models = styleModels(style).filter((id) => supportedModels.some((m) => m.id === id));
    updateGenerator(generator.id, {
      aspectRatio: style.aspectRatio,
      seedreamSize: style.seedreamSize,
      ...(models.length > 0 ? { modelIds: models } : {}),
    });
    if (showGeometryLock) setGeometryLock(style.geometryLock);
  }

  const activeGenerator = generators.find((g) => g.id === activeId) ?? generators[0];
  const resolvedActiveId = activeGenerator?.id ?? generators[0]?.id;

  const supportedIds = useMemo(() => supportedModels.map((m) => m.id), [supportedModels]);
  const getGeneratorModelIds = (generator: ImageGenerator): string[] =>
    validModelIds(generator, supportedIds, fallbackModelId);

  function toggleGeneratorModel(generatorId: string, modelId: string) {
    setGenerators((prev) =>
      prev.map((g) =>
        g.id === generatorId ? { ...g, modelIds: toggleModelId(g.modelIds, modelId, supportedIds) } : g,
      ),
    );
  }

  const readyCount = generators.filter((g) => g.prompt.trim()).length;
  const isBusy = disabled || runningAll;
  // Server-computed usage decides whether anything can run; editing prompts stays available.
  const { data: usage } = useUsageStatus();
  // Plan-included tools (structural models, masked fill) don't draw on the budget while today's
  // allowance lasts, so they neither count toward the estimate nor get blocked by a spent budget.
  const includedLeft = includedLeftNow(usage);
  const readyModelIds = generators.filter((g) => g.prompt.trim()).flatMap((g) => getGeneratorModelIds(g));
  const estimatedCost = meteredCost(
    generators.flatMap((g) => getGeneratorModelIds(g)),
    includedLeft,
    (id) => estimateLoopCost({ modelIds: [id], resolution: "draft" as Resolution }),
  );
  const onAllowance = (ids: string[]) => ids.length > 0 && !!usage && canRunIncluded(usage) && meteredCost(ids, includedLeft, () => 1) === 0;
  const budgetBlocked = isGenerationBlocked(usage);
  const runBlocked = budgetBlocked && !onAllowance(readyModelIds);
  const overRemaining =
    !!usage && usage.remainingUsd !== null && !runBlocked && estimatedCost > usage.remainingUsd + 1e-9;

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
    const next = makeGenerator(name, prompt, modelId ?? fallbackModelId);
    setGenerators((prev) => [...prev, next]);
    setActiveId(next.id);
  }

  function duplicateGenerator(generator: ImageGenerator) {
    const name = nextGeneratorName(generators.map((g) => g.name));
    const next: ImageGenerator = {
      ...generator,
      id: freshGeneratorId(),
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

  function copyPrompt(generator: ImageGenerator, text: string) {
    void navigator.clipboard?.writeText(text);
    setCopiedId(generator.id);
    setTimeout(() => setCopiedId((c) => (c === generator.id ? null : c)), 1500);
  }

  async function runGenerator(generator: ImageGenerator, opts: { fromBoardRun?: boolean } = {}) {
    if (!generator.prompt.trim() || (isBusy && !opts.fromBoardRun)) return;
    const prompt = composeBrief(generator.prompt, generator.brief);
    const modelIds = getGeneratorModelIds(generator);
    if (modelIds.length === 0) return;

    setActiveId(generator.id);
    updateGenerator(generator.id, { status: "running" });
    try {
      const result = await onSubmit(prompt, buildSubmitOptions(generator, {
        modelIds,
        geometryLock: showGeometryLock ? geometryLock : undefined,
        compile: useCompiler,
        bestOf,
      }));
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
          const result = await onSubmit(composeBrief(g.prompt, g.brief), buildSubmitOptions(g, {
            modelIds: spec.modelIds,
            geometryLock: showGeometryLock ? geometryLock : undefined,
            compile: useCompiler,
            bestOf,
            batchId,
            generatorLabel: g.name,
          }));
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

  return (
    <div className="flex flex-col gap-4">
      {/* Header + batch actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-neutral-900">Image generators</h2>
          <p className="mt-1 text-sm text-neutral-500">{workflowHint}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${overRemaining ? "bg-amber-100 text-amber-800" : "bg-neutral-100 text-neutral-600"}`}
            title={overRemaining && usage ? `Only ${formatUsd(usage.remainingUsd ?? 0)} left today — some generators won't run` : undefined}
          >
            ≈ ${estimatedCost.toFixed(2)} total{overRemaining && usage ? ` · ${formatUsd(usage.remainingUsd ?? 0)} left` : ""}
          </span>
          <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-600">
            {readyCount}/{generators.length} ready
          </span>
        </div>
      </div>

      {runBlocked && usage && <UsageLimitNotice status={usage} />}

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
          disabled={isBusy || runBlocked || readyCount === 0}
          className="inline-flex min-h-[40px] items-center rounded-xl bg-neutral-900 px-4 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-35"
        >
          {runningAll ? "Running all…" : `Generate all (${readyCount})`}
        </button>
        {currentPrompt && (
          <button
            type="button"
            onClick={() => addGenerator(currentPrompt, suggestedModelId ?? undefined)}
            disabled={isBusy}
            className="inline-flex min-h-[40px] items-center rounded-xl border border-cerion-accent/25 bg-cerion-accent/10 px-4 text-sm font-medium text-cerion-accent hover:bg-cerion-accent/15 disabled:opacity-40"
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
          generator.id === resolvedActiveId ? (
            <div key={generator.id}>
              <GeneratorCard
                generator={generator}
                modelIds={getGeneratorModelIds(generator)}
                supportedModels={supportedModels}
                droppedModels={droppedModelIds(generator.modelIds, supportedIds)}
                candidates={candidates.filter((c) => c.generatorId === generator.id)}
                status={status}
                cardStatus={cardStatuses[generator.id]}
                inputKind={inputKind}
                isBusy={isBusy}
                runBlocked={budgetBlocked && !onAllowance(getGeneratorModelIds(generator))}
                includedLeft={includedLeft}
                canDelete={generators.length > 1}
                showGeometryLock={showGeometryLock}
                geometryLock={geometryLock}
                useCompiler={useCompiler}
                bestOf={bestOf}
                briefOpen={briefOpen}
                keywordDraft={keywordDraft}
                enhancing={enhancingId === generator.id}
                enhanceNote={enhanceNote}
                uploadingRef={uploadingRefId === generator.id}
                refError={refError}
                copied={copiedId === generator.id}
                onUpdate={(patch) => updateGenerator(generator.id, patch)}
                onToggleModel={(modelId) => toggleGeneratorModel(generator.id, modelId)}
                onRun={() => void runGenerator(generator)}
                onDuplicate={() => duplicateGenerator(generator)}
                onDelete={() => deleteGenerator(generator.id)}
                onEnhance={() => void enhancePrompt(generator)}
                onToggleBriefOpen={() => setBriefOpen((v) => !v)}
                onToggleBriefPhrase={(phrase) => toggleBrief(generator, phrase)}
                onKeywordDraftChange={setKeywordDraft}
                onAddKeyword={() => addKeyword(generator)}
                onGeometryLockChange={setGeometryLock}
                onUseCompilerChange={setUseCompiler}
                onBestOfChange={setBestOf}
                onAddReferenceImages={(files) => void addReferenceImages(generator, files)}
                onRemoveReferenceImage={(url) => removeReferenceImage(generator, url)}
                onCopyPrompt={(text) => copyPrompt(generator, text)}
                onDeleteCandidate={onDeleteCandidate}
              />
            </div>
          ) : (
            <div key={generator.id}>
              <CollapsedGeneratorCard
                generator={generator}
                index={index}
                modelIds={getGeneratorModelIds(generator)}
                badge={statusBadge(cardStatuses[generator.id], generator.status)}
                hasResults={candidates.some((c) => c.generatorId === generator.id && c.imageUrl)}
                isBusy={isBusy}
                runBlocked={budgetBlocked && !onAllowance(getGeneratorModelIds(generator))}
                onOpen={() => setActiveId(generator.id)}
                onRun={() => void runGenerator(generator)}
              />
            </div>
          ),
        )}
      </div>

      {generators.length > 1 && (
        <p className="text-center text-[11px] text-neutral-400">
          Tap a collapsed card to edit it · Use Run for a quick generate without opening
        </p>
      )}

      {activeGenerator && (
        <StyleLibrary
          generator={activeGenerator}
          styles={styles}
          savingStyle={savingStyle}
          styleName={styleName}
          isBusy={isBusy}
          onStartSave={() => { setSavingStyle(true); setStyleName(""); }}
          onCancelSave={() => setSavingStyle(false)}
          onStyleNameChange={setStyleName}
          onSave={() => saveCurrentStyle(activeGenerator)}
          onApply={(style) => applyStyle(activeGenerator, style)}
          onDelete={(styleId) => persist(removeStyle(styles, styleId))}
        />
      )}
    </div>
  );
}
