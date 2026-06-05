"use client";

import { use, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useGenerateLoop } from "@/hooks/useGenerateLoop";
import { RenderViewport } from "@/components/canvas/RenderViewport";
import { GenerationStudioPanel, type StudioGenerateOptions } from "@/components/canvas/GenerationStudioPanel";
import { VersionTimeline } from "@/components/canvas/VersionTimeline";
import { ProjectCanvasSkeleton } from "@/components/canvas/ProjectCanvasSkeleton";
import { GenerationAlerts, QcSoftBanner } from "@/components/canvas/GenerationAlerts";
import type { Project, RenderVersion } from "@/lib/db/types";

async function fetchProject(id: string): Promise<{ project: Project; versions: RenderVersion[] }> {
  const res = await fetch(`/api/projects/${id}`);
  if (!res.ok) throw new Error("failed to load project");
  return res.json();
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

  const versions = data?.versions ?? [];
  const current = versions.find((v) => v.id === currentId) ?? versions[versions.length - 1];

  const { generate, status, candidates, error } = useGenerateLoop(
    projectId,
    data?.project.input_kind ?? "photoreal_edit",
  );

  async function runGenerate(
    instruction: string,
    resolution: "draft" | "final" = "draft",
    controls?: StudioGenerateOptions,
  ) {
    lastInstructionRef.current = instruction;
    const result = await generate({
      parentVersionId: current?.id,
      sourceImageUrl: current?.signedUrl,
      instruction,
      resolution,
      mode: controls?.mode,
      aspectRatio: controls?.aspectRatio,
      seedreamSize: controls?.seedreamSize,
      models: controls?.models,
      appendResults: controls?.appendResults,
    });
    if (result?.version?.id) {
      setCurrentId(result.version.id);
      if (result.passedThreshold === false) setQcWarnVersionId(result.version.id);
      else if (result.passedThreshold === true) setQcWarnVersionId(null);
    }
    return result;
  }

  async function handleGenerate(instruction: string, controls: StudioGenerateOptions) {
    await runGenerate(instruction, "draft", controls);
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
    if (!current) return;
    await runGenerate(current.feedback_text ?? "render at final quality", "final");
  }

  function handleRetry() {
    const instruction = lastInstructionRef.current || current?.feedback_text;
    if (instruction) void runGenerate(instruction, "draft");
  }

  const isGenerating = status === "generating";
  const canApprove = !!current && current.status !== "approved" && !isGenerating;
  const canRenderFinal = canApprove;
  const isApproved = current?.status === "approved";
  const showQcBanner = !!current && qcWarnVersionId === current.id;

  if (isLoading || !data) return <ProjectCanvasSkeleton />;

  return (
    <main className="mx-auto max-w-6xl animate-fade-scale-in p-4 sm:p-6">
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-8">
        <section className="flex min-w-0 flex-col gap-4">
          <h1 className="text-lg font-semibold tracking-tight">{data.project.title}</h1>
          <RenderViewport current={current} status={status} />

          <div className="sticky bottom-0 z-10 -mx-1 flex flex-col gap-2 rounded-xl border border-neutral-200/80 bg-white/95 p-3 shadow-sm backdrop-blur-sm lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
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
        </section>

        <aside className="flex min-w-0 flex-col gap-5 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto">
          <VersionTimeline versions={versions} currentId={current?.id} onSelect={setCurrentId} />
          <GenerationStudioPanel
            disabled={isGenerating}
            inputKind={data.project.input_kind}
            candidates={candidates}
            status={status}
            currentPrompt={current?.feedback_text}
            onSubmit={handleGenerate}
          />
        </aside>
      </div>
    </main>
  );
}
