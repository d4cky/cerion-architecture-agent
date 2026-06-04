"use client";

import { use, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useGenerateLoop } from "@/hooks/useGenerateLoop";
import { RenderViewport } from "@/components/canvas/RenderViewport";
import { FeedbackComposer } from "@/components/canvas/FeedbackComposer";
import { CandidateGrid } from "@/components/canvas/CandidateGrid";
import { VersionTimeline } from "@/components/canvas/VersionTimeline";
import type { Project, RenderVersion } from "@/lib/db/types";

async function fetchProject(id: string): Promise<{ project: Project; versions: RenderVersion[] }> {
  const res = await fetch(`/api/projects/${id}`);
  if (!res.ok) throw new Error("failed to load project");
  return res.json();
}

export default function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["project", projectId], queryFn: () => fetchProject(projectId) });

  const [currentId, setCurrentId] = useState<string | undefined>();
  const [approving, setApproving] = useState(false);
  const versions = data?.versions ?? [];
  const current = versions.find((v) => v.id === currentId) ?? versions[versions.length - 1];

  const { generate, status, candidates, error } = useGenerateLoop(
    projectId,
    data?.project.input_kind ?? "photoreal_edit",
  );

  async function handleGenerate(instruction: string) {
    const result = await generate({
      parentVersionId: current?.id,
      sourceImageUrl: current?.signedUrl,
      instruction,
      mode: "quality",
      resolution: "draft",
    });
    if (result?.version?.id) setCurrentId(result.version.id);
  }

  async function handleApprove() {
    if (!current) return;
    setApproving(true);
    try {
      await fetch(`/api/versions/${current.id}/approve`, { method: "POST" });
      await queryClient.invalidateQueries({ queryKey: ["project", projectId] });
    } finally {
      setApproving(false);
    }
  }

  async function handleRenderFinal() {
    if (!current) return;
    const result = await generate({
      parentVersionId: current.id,
      sourceImageUrl: current.signedUrl,
      instruction: current.feedback_text ?? "render at final quality",
      mode: "quality",
      resolution: "final",
    });
    if (result?.version?.id) setCurrentId(result.version.id);
  }

  const isGenerating = status === "generating";
  const canApprove = !!current && current.status !== "approved" && !isGenerating;
  const canRenderFinal = canApprove;

  if (!data) return <main className="p-6 text-sm text-neutral-500">Loading…</main>;

  return (
    <main className="mx-auto grid max-w-5xl gap-4 p-6 md:grid-cols-[1fr_320px]">
      <section>
        <h1 className="mb-2 text-lg font-semibold">{data.project.title}</h1>
        <RenderViewport current={current} status={status} />
      </section>

      <aside className="flex flex-col gap-4">
        <VersionTimeline versions={versions} currentId={current?.id} onSelect={setCurrentId} />

        {/* Approve / Render Final actions */}
        <div className="flex gap-2">
          <button
            disabled={!canApprove || approving}
            onClick={handleApprove}
            className="flex-1 rounded border border-neutral-900 px-3 py-1.5 text-sm disabled:opacity-40"
          >
            {approving ? "Approving…" : current?.status === "approved" ? "Approved ✓" : "Approve"}
          </button>
          <button
            disabled={!canRenderFinal || isGenerating}
            onClick={handleRenderFinal}
            className="flex-1 rounded bg-neutral-900 px-3 py-1.5 text-sm text-white disabled:opacity-40"
          >
            Render Final
          </button>
        </div>

        {/* Error / status messages */}
        {error === "resolution_exceeded" && (
          <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-700">
            Final render needs the paid tier — approved at draft quality for now.
          </p>
        )}
        {error === "all_models_failed" && (
          <p className="rounded bg-red-50 px-3 py-2 text-xs text-red-700">
            All models failed. Try again or refine your instruction.
          </p>
        )}
        {error === "save_failed" && (
          <p className="rounded bg-red-50 px-3 py-2 text-xs text-red-700">
            Failed to save version. Check your connection and try again.
          </p>
        )}

        <FeedbackComposer disabled={isGenerating} onSubmit={handleGenerate} />
        <CandidateGrid candidates={candidates} />
      </aside>
    </main>
  );
}
