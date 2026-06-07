"use client";

import { use, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useGenerateLoop } from "@/hooks/useGenerateLoop";
import { RenderViewport } from "@/components/canvas/RenderViewport";
import { GenerationStudioPanel, type StudioGenerateOptions } from "@/components/canvas/GenerationStudioPanel";
import { VersionTimeline } from "@/components/canvas/VersionTimeline";
import { ProjectCanvasSkeleton } from "@/components/canvas/ProjectCanvasSkeleton";
import { GenerationAlerts, QcSoftBanner } from "@/components/canvas/GenerationAlerts";
import { BUILD_SHA_SHORT } from "@/lib/buildInfo";
import { fetchVersionTitle } from "@/lib/title/fetchVersionTitle";
import type { Project, RenderVersion } from "@/lib/db/types";

async function fetchProject(id: string): Promise<{ project: Project; versions: RenderVersion[] }> {
  const res = await fetch(`/api/projects/${id}`);
  if (!res.ok) throw new Error("failed to load project");
  return res.json();
}

function isBaseVersion(version: RenderVersion) {
  return version.parent_id === null && version.feedback_text === null;
}

function patchVersionTitle(
  queryClient: ReturnType<typeof useQueryClient>,
  projectId: string,
  versionId: string,
  title: string,
) {
  queryClient.setQueryData<{ project: Project; versions: RenderVersion[] }>(
    ["project", projectId],
    (old) => {
      if (!old) return old;
      return {
        ...old,
        versions: old.versions.map((v) => (v.id === versionId ? { ...v, title } : v)),
      };
    },
  );
}

export default function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => fetchProject(projectId),
  });

  const [currentId, setCurrentId] = useState<string | undefined>();
  const [approving, setApproving] = useState(false);
  const [qcWarnVersionId, setQcWarnVersionId] = useState<string | null>(null);
  const lastInstructionRef = useRef<string>("");
  // Remember the exact controls + resolution of the last run so "Try again" retries
  // the SAME generator/model, not the default cheapest one.
  const lastControlsRef = useRef<StudioGenerateOptions | undefined>(undefined);
  const lastResolutionRef = useRef<"draft" | "final">("draft");

  const versions = data?.versions ?? [];
  const generatedVersions = versions.filter((v) => !isBaseVersion(v));
  const current = versions.find((v) => v.id === currentId) ?? versions[versions.length - 1];

  // Fetch AI title for the current version (retries while server generates in background).
  useEffect(() => {
    if (!current || isBaseVersion(current) || current.title) return;
    let cancelled = false;
    void (async () => {
      const title = await fetchVersionTitle(current.id);
      if (!cancelled && title) patchVersionTitle(queryClient, projectId, current.id, title);
    })();
    return () => {
      cancelled = true;
    };
  }, [current?.id, current?.title, projectId, queryClient]);

  const { generate, status, candidates, error, removeCandidate } = useGenerateLoop(
    projectId,
    data?.project.input_kind ?? "photoreal_edit",
  );

  async function runGenerate(
    instruction: string,
    resolution: "draft" | "final" = "draft",
    controls?: StudioGenerateOptions,
    overrides?: { parentVersionId?: string; sourceImageUrl?: string; source?: "revise" | "board" | "compare" | "final" },
  ) {
    lastInstructionRef.current = instruction;
    lastControlsRef.current = controls;
    lastResolutionRef.current = resolution;
    const result = await generate({
      parentVersionId: overrides?.parentVersionId ?? current?.id,
      sourceImageUrl: overrides?.sourceImageUrl ?? current?.signedUrl,
      instruction,
      resolution,
      mode: controls?.mode,
      aspectRatio: controls?.aspectRatio,
      seedreamSize: controls?.seedreamSize,
      models: controls?.models,
      appendResults: controls?.appendResults,
      generatorId: controls?.generatorId,
      batchId: controls?.batchId,
      generatorLabel: controls?.generatorLabel,
      source: overrides?.source,
    });
    // Board runs (generatorId set) keep their parent stable — don't advance the viewport
    // or the version tree anchor while Generate All is running multiple cards.
    if (result?.version?.id && !controls?.generatorId) {
      setCurrentId(result.version.id);
      if (result.passedThreshold === false) setQcWarnVersionId(result.version.id);
      else if (result.passedThreshold === true) setQcWarnVersionId(null);
      // Title generates server-side after save; poll until it lands in the cache.
      void fetchVersionTitle(result.version.id, { retries: 5 }).then((title) => {
        if (title) patchVersionTitle(queryClient, projectId, result.version!.id, title);
      });
    }
    return result;
  }

  async function handleGenerate(instruction: string, controls: StudioGenerateOptions) {
    return await runGenerate(instruction, "draft", controls);
  }

  async function handleApprove() {
    if (!current) return;
    setApproving(true);
    try {
      const res = await fetch(`/api/versions/${current.id}/approve`, { method: "POST" });
      if (!res.ok) throw new Error("approve_failed");
      await queryClient.invalidateQueries({ queryKey: ["project", projectId] });
    } finally {
      setApproving(false);
    }
  }

  async function handleRenderFinal() {
    if (!current || !current.feedback_text) return;
    const modelId = current.model_used ?? undefined;
    // Generate from the same source image the draft used — avoids generational artifact stacking
    // that occurs when using the draft output as input. The final appears as a child of the draft
    // in the version tree (parentVersionId = current.id) so the hierarchy makes sense to the user.
    const draftParent = versions.find((v) => v.id === current.parent_id);
    const sourceImageUrl = draftParent?.signedUrl ?? current.signedUrl;
    // Seedream named presets are already full-res; only upgrade auto_2K → auto_4K.
    const storedSize = current.seedream_size as import("@/lib/engine/types").SeedreamImageSize | null;
    const finalSeedreamSize = storedSize === "auto_2K" ? "auto_4K" : (storedSize ?? "auto_4K");
    await runGenerate(
      current.feedback_text,
      "final",
      {
        models: modelId ? [modelId] : undefined,
        aspectRatio: (current.aspect_ratio as import("@/lib/engine/types").AspectRatio | null) ?? undefined,
        seedreamSize: modelId?.includes("seedream") ? finalSeedreamSize : undefined,
      },
      {
        parentVersionId: current.id,  // final is a child of the draft, not a sibling
        sourceImageUrl,
        source: "final",
      },
    );
  }

  function handleRetry() {
    const instruction = lastInstructionRef.current || current?.feedback_text;
    if (instruction) void runGenerate(instruction, lastResolutionRef.current, lastControlsRef.current);
  }

  const isGenerating = status === "generating";
  const canApprove = !!current && current.status !== "approved" && !isGenerating;
  const canRenderFinal =
    !!current &&
    !isBaseVersion(current) &&
    !!current.feedback_text &&
    current.source !== "final" &&
    current.resolution !== "final" &&
    !isGenerating;
  const isApproved = current?.status === "approved";
  const showQcBanner = !!current && qcWarnVersionId === current.id;
  const currentScore = typeof current?.qc_score === "number" ? current.qc_score.toFixed(2) : "—";
  const currentModel = current?.model_used?.split("/").pop() ?? "source";

  if (isLoading || !data) return <ProjectCanvasSkeleton />;

  return (
    <main className="min-h-screen animate-fade-scale-in bg-neutral-50">
      <nav className="sticky top-0 z-30 border-b border-neutral-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm font-medium text-neutral-700 transition-colors hover:border-neutral-300 hover:bg-neutral-50"
            >
              ← Dashboard
            </Link>
            <div>
              <p className="text-sm font-semibold text-neutral-950">{data.project.title}</p>
              <p className="text-xs capitalize text-neutral-500">{data.project.input_kind.replace(/_/g, " ")}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="hidden rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1.5 font-medium text-cyan-700 sm:inline-flex">
              172 mock credits
            </span>
            <span className="rounded-full border border-neutral-200 bg-white px-3 py-1.5 font-medium text-neutral-700">
              Duc Studio
            </span>
            <span
              className="hidden rounded-full border border-neutral-100 bg-neutral-50 px-2 py-1 font-mono text-[10px] text-neutral-400 lg:inline"
              title={`Build ${BUILD_SHA_SHORT}`}
            >
              {BUILD_SHA_SHORT}
            </span>
          </div>
        </div>
      </nav>

      <div className="mx-auto grid max-w-[1440px] gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_560px] lg:items-start lg:gap-6 lg:px-8">
        <section className="flex min-w-0 flex-col gap-5">
          <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-neutral-400">Image viewer</p>
                <h1 className="text-lg font-semibold tracking-tight text-neutral-950">
                  {(current && !isBaseVersion(current) ? current.title : null) ?? data.project.title}
                </h1>
              </div>
              <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium capitalize text-neutral-600">
                {current?.resolution ?? "draft"}
              </span>
            </div>
            <RenderViewport
              current={current}
              status={status}
              onImageError={() => { void queryClient.invalidateQueries({ queryKey: ["project", projectId] }); }}
            />
          </div>

          <div className="sticky bottom-0 z-10 flex flex-col gap-3 rounded-2xl border border-neutral-200/80 bg-white/95 p-4 shadow-sm backdrop-blur-sm lg:static lg:border-neutral-200 lg:bg-white lg:shadow-sm">
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                disabled={!canApprove || approving}
                onClick={handleApprove}
                className="min-h-[44px] flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium transition-colors hover:border-neutral-400 active:scale-[0.98] disabled:opacity-40"
              >
                {approving ? "Approving…" : isApproved ? "Approved ✓" : "Approve"}
              </button>
              <button
                type="button"
                disabled={!canRenderFinal || isGenerating}
                onClick={handleRenderFinal}
                className="min-h-[44px] flex-1 rounded-lg bg-neutral-900 px-3 py-2 text-sm font-medium text-white hover:bg-neutral-800 active:scale-[0.98] disabled:opacity-40"
              >
                Render Final
              </button>
            </div>
            <p className="text-center text-[11px] text-neutral-500 lg:text-left">
              Happy with this draft? Approve it, or describe changes in Revise.
            </p>
          </div>

          <GenerationAlerts status={status} error={error} onRetry={handleRetry} />
          <QcSoftBanner show={showQcBanner} />

          <div className="grid gap-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-neutral-400">Generated</p>
              <p className="mt-1 text-sm font-semibold text-neutral-900">{generatedVersions.length}</p>
              <p className="mt-0.5 text-[10px] text-neutral-400">base not counted</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-neutral-400">Current</p>
              <p className="mt-1 text-sm font-semibold capitalize text-neutral-900">
                {current && isBaseVersion(current) ? "base" : current?.status ?? "empty"}
              </p>
              <p className="mt-0.5 text-[10px] text-neutral-400">
                {current && isBaseVersion(current) ? "source image" : "revision"}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-neutral-400">Model</p>
              <p className="mt-1 truncate text-sm font-semibold text-neutral-900">{currentModel}</p>
              <p className="mt-0.5 text-[10px] text-neutral-400">selected render</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-neutral-400">QC</p>
              <p className="mt-1 text-sm font-semibold text-neutral-900">{currentScore}</p>
              <p className="mt-0.5 text-[10px] text-neutral-400">match score</p>
            </div>
          </div>
        </section>

        <aside className="flex min-w-0 flex-col gap-5 lg:max-h-[calc(100vh-5.5rem)] lg:overflow-y-auto lg:pr-1">
          <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-5">
            <VersionTimeline versions={versions} currentId={current?.id} onSelect={setCurrentId} />
          </div>
          <GenerationStudioPanel
            disabled={isGenerating}
            inputKind={data.project.input_kind}
            hasSourceImage={!!current?.signedUrl}
            candidates={candidates}
            status={status}
            currentPrompt={current?.feedback_text}
            onDeleteCandidate={removeCandidate}
            onSubmit={handleGenerate}
          />
        </aside>
      </div>
    </main>
  );
}
