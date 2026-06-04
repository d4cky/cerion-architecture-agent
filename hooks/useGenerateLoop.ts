"use client";

import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { orchestrate } from "@/lib/engine/orchestrator";
import type { InputType, Mode, Resolution } from "@/lib/engine/types";

export type LoopStatus = "idle" | "generating" | "done" | "error";
export interface LiveCandidate {
  modelId: string;
  imageUrl: string; // fal url, for instant preview while generating
  score?: number;
}

export function useGenerateLoop(projectId: string, inputKind: InputType) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<LoopStatus>("idle");
  const [candidates, setCandidates] = useState<LiveCandidate[]>([]);
  const [error, setError] = useState<string | null>(null);

  const generate = useCallback(
    async (opts: {
      parentVersionId?: string;
      sourceImageUrl?: string;
      instruction: string;
      mode?: Mode;
      resolution?: Resolution;
    }) => {
      setStatus("generating");
      setCandidates([]);
      setError(null);

      try {
        const out = await orchestrate(
          {
            instruction: opts.instruction,
            inputType: inputKind,
            mode: opts.mode ?? "quality",
            resolution: opts.resolution ?? "draft",
            sourceImageUrl: opts.sourceImageUrl,
          },
          {
            // First image paints the instant the fastest model returns.
            onCandidate: (r) =>
              setCandidates((prev) => [...prev, { modelId: r.modelId, imageUrl: r.imageUrl }]),
            // QC badge lands a beat later, without blocking the first paint.
            onGraded: (g) =>
              setCandidates((prev) =>
                prev.map((c) => (c.modelId === g.modelId ? { ...c, score: g.qc.score } : c)),
              ),
          },
        );

        if (!out.winner) {
          setStatus("error");
          setError("All models failed.");
          return null;
        }

        // Persist winner + record version (short server op).
        const res = await fetch("/api/versions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId,
            parentVersionId: opts.parentVersionId,
            instruction: opts.instruction,
            modelUsed: out.winner.modelId,
            qcScore: out.winner.qc.score,
            falImageUrl: out.winner.imageUrl,
            costUsd: out.totalCostUsd,
            passedThreshold: out.passedThreshold,
          }),
        });
        if (!res.ok) {
          setStatus("error");
          setError("Failed to save version.");
          return null;
        }
        const version = await res.json();
        await queryClient.invalidateQueries({ queryKey: ["project", projectId] });
        setStatus("done");
        return { version, passedThreshold: out.passedThreshold as boolean };
      } catch (e) {
        setStatus("error");
        setError(e instanceof Error ? e.message : "error");
        return null;
      }
    },
    [projectId, inputKind, queryClient],
  );

  return { generate, status, candidates, error };
}
