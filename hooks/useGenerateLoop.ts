"use client";

import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { orchestrate } from "@/lib/engine/orchestrator";
import type { AspectRatio, InputType, Mode, Resolution } from "@/lib/engine/types";

export type LoopStatus = "idle" | "generating" | "done" | "error";
export type LoopError =
  | "resolution_exceeded"
  | "save_failed"
  | "all_models_failed"
  | "fal_balance"
  | "unknown";

function classifyOrchestrationFailure(failures?: string[]): LoopError {
  const text = (failures ?? []).join(" ").toLowerCase();
  if (text.includes("exhausted balance") || text.includes("user is locked") || text.includes("top up")) {
    return "fal_balance";
  }
  return "all_models_failed";
}

export interface LiveCandidate {
  modelId: string;
  imageUrl: string; // fal url, for instant preview while generating
  score?: number;
}

export function useGenerateLoop(projectId: string, inputKind: InputType) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<LoopStatus>("idle");
  const [candidates, setCandidates] = useState<LiveCandidate[]>([]);
  const [error, setError] = useState<LoopError | null>(null);

  const generate = useCallback(
    async (opts: {
      parentVersionId?: string;
      sourceImageUrl?: string;
      instruction: string;
      mode?: Mode;
      resolution?: Resolution;
      aspectRatio?: AspectRatio;
      models?: string[];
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
            aspectRatio: opts.aspectRatio,
            models: opts.models,
          },
          {
            onCandidate: (r) =>
              setCandidates((prev) => [...prev, { modelId: r.modelId, imageUrl: r.imageUrl }]),
            onGraded: (g) =>
              setCandidates((prev) =>
                prev.map((c) => (c.modelId === g.modelId ? { ...c, score: g.qc.score } : c)),
              ),
          },
        );

        if (!out.winner) {
          setStatus("error");
          setError(classifyOrchestrationFailure(out.failures));
          return null;
        }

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

        // Proxy returns 403 resolution_exceeded when MAX_RESOLUTION=draft and final is requested.
        if (!res.ok) {
          const body = await res.json().catch(() => ({})) as { error?: string };
          if (body.error === "resolution_exceeded" || res.status === 403) {
            setStatus("error");
            setError("resolution_exceeded");
            return null;
          }
          setStatus("error");
          setError("save_failed");
          return null;
        }

        const version = await res.json();
        await queryClient.invalidateQueries({ queryKey: ["project", projectId] });
        setStatus("done");
        return { version, passedThreshold: out.passedThreshold as boolean };
      } catch (e) {
        // Catch resolution_exceeded thrown from within orchestrate (fal proxy 403).
        const msg = e instanceof Error ? e.message : "";
        if (msg.includes("resolution_exceeded")) {
          setStatus("error");
          setError("resolution_exceeded");
          return null;
        }
        setStatus("error");
        setError("unknown");
        return null;
      }
    },
    [projectId, inputKind, queryClient],
  );

  return { generate, status, candidates, error };
}
