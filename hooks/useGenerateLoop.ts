"use client";

import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { orchestrate } from "@/lib/engine/orchestrator";
import { findCachedVersion } from "@/lib/cache";
import type { RenderVersion } from "@/lib/db/types";
import type { AspectRatio, InputType, Mode, Resolution, SeedreamImageSize } from "@/lib/engine/types";

export type LoopStatus = "idle" | "generating" | "done" | "error";
export type LoopError =
  | "resolution_exceeded"
  | "daily_cap"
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
  id: string;
  runId: string;
  modelId: string;
  imageUrl: string;
  prompt?: string;
  score?: number;
  /** UI timing only: elapsed ms from pressing Generate until image landed. */
  returnedAtMs?: number;
  /** UI timing only: elapsed ms from pressing Generate until QC landed. */
  gradedAtMs?: number;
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
      seedreamSize?: SeedreamImageSize;
      models?: string[];
      appendResults?: boolean;
    }) => {
      setStatus("generating");
      if (!opts.appendResults) setCandidates([]);
      setError(null);

      // Cache check: reuse an existing ready version with same parent + instruction.
      const cachedVersions =
        queryClient.getQueryData<{ versions: RenderVersion[] }>(["project", projectId])
          ?.versions ?? [];
      const cached = findCachedVersion({
        parentId: opts.parentVersionId,
        instruction: opts.instruction,
        versions: cachedVersions,
      });
      if (cached) {
        setStatus("done");
        return { version: cached, passedThreshold: (cached.qc_score ?? 0) >= 0.75 };
      }

      try {
        const startedAt = Date.now();
        const runId = `${startedAt}-${Math.random().toString(36).slice(2)}`;
        const out = await orchestrate(
          {
            instruction: opts.instruction,
            inputType: inputKind,
            // Default to 'cost' (single cheapest model). Quality fan-out is an explicit opt-in.
            mode: opts.mode ?? "cost",
            resolution: opts.resolution ?? "draft",
            sourceImageUrl: opts.sourceImageUrl,
            aspectRatio: opts.aspectRatio,
            seedreamSize: opts.seedreamSize,
            models: opts.models,
          },
          {
            onCandidate: (r) =>
              setCandidates((prev) => [
                ...prev,
                {
                  id: `${runId}-${r.modelId}`,
                  runId,
                  modelId: r.modelId,
                  imageUrl: r.imageUrl,
                  prompt: opts.instruction,
                  returnedAtMs: Date.now() - startedAt,
                },
              ]),
            onGraded: (g) =>
              setCandidates((prev) =>
                prev.map((c) =>
                  c.runId === runId && c.modelId === g.modelId
                    ? { ...c, score: g.qc.score, gradedAtMs: Date.now() - startedAt }
                    : c,
                ),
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
            resolution: opts.resolution ?? "draft",
          }),
        });

        if (!res.ok) {
          const body = await res.json().catch(() => ({})) as { error?: string };
          if (body.error === "daily_spend_cap_exceeded" || res.status === 402) {
            setStatus("error");
            setError("daily_cap");
            return null;
          }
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
