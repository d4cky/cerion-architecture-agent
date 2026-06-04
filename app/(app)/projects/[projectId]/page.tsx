"use client";

import { use, useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
  const { data } = useQuery({ queryKey: ["project", projectId], queryFn: () => fetchProject(projectId) });

  const [currentId, setCurrentId] = useState<string | undefined>();
  const versions = data?.versions ?? [];
  const current = versions.find((v) => v.id === currentId) ?? versions[versions.length - 1];

  const { generate, status, candidates } = useGenerateLoop(
    projectId,
    data?.project.input_kind ?? "photoreal_edit",
  );

  async function handleGenerate(instruction: string) {
    const result = await generate({
      parentVersionId: current?.id,
      sourceImageUrl: current?.signedUrl,
      instruction,
    });
    if (result?.version?.id) setCurrentId(result.version.id);
  }

  if (!data) return <main className="p-6 text-sm text-neutral-500">Loading…</main>;

  return (
    <main className="mx-auto grid max-w-5xl gap-4 p-6 md:grid-cols-[1fr_320px]">
      <section>
        <h1 className="mb-2 text-lg font-semibold">{data.project.title}</h1>
        <RenderViewport current={current} status={status} />
      </section>
      <aside className="flex flex-col gap-4">
        <VersionTimeline versions={versions} currentId={current?.id} onSelect={setCurrentId} />
        <FeedbackComposer disabled={status === "generating"} onSubmit={handleGenerate} />
        <CandidateGrid candidates={candidates} />
      </aside>
    </main>
  );
}
