"use client";

import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { orchestrate } from "@/lib/engine/orchestrator";
import { uploadMaskToFal } from "@/lib/editor/uploadMask";
import { defaultRecipe } from "@/lib/editor/recipe";
import { findCachedVersion } from "@/lib/cache";
import { normalizeQcScore } from "@/lib/ui/formatNumber";
import type { RenderVersion } from "@/lib/db/types";
import type { AspectRatio, InputType, Mode, ModelQueueStatus, Resolution, SeedreamImageSize } from "@/lib/engine/types";

export type LoopStatus = "idle" | "generating" | "done" | "error";
export type LoopError =
  | "resolution_exceeded"
  | "daily_cap"
  | "save_failed"
  | "all_models_failed"
  | "qc_unavailable"
  | "fal_balance"
  | "model_timeout"
  | "unknown";

function classifyOrchestrationFailure(failures?: string[]): LoopError {
  const text = (failures ?? []).join(" ").toLowerCase();
  // Proxy-enforced limits, surfaced from the fal adapter's error body. Check these first so a
  // spend/resolution block reads as itself, not a generic "every model failed".
  if (text.includes("spend_cap") || text.includes("daily_cap")) {
    return "daily_cap";
  }
  if (text.includes("resolution_exceeded")) {
    return "resolution_exceeded";
  }
  if (text.includes("qc_unavailable") || text.includes("service disabled") || text.includes("aiplatform.googleapis.com")) {
    return "qc_unavailable";
  }
  if (text.includes("exhausted balance") || text.includes("user is locked") || text.includes("top up")) {
    return "fal_balance";
  }
  if (text.includes("timed out")) {
    return "model_timeout";
  }
  return "all_models_failed";
}

export interface LiveCandidate {
  id: string;
  runId: string;
  generatorId?: string;
  modelId: string;
  imageUrl: string;
  prompt?: string;
  score?: number;
  /** Fal queue status while waiting for the image. Cleared once imageUrl is set. */
  queueStatus?: ModelQueueStatus;
  /** Position in fal queue when status is IN_QUEUE. */
  queuePosition?: number;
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
  // Data flywheel: the project's trained style LoRA, fetched once and reused across renders.
  const loraRef = useRef<{ loaded: boolean; url: string | undefined }>({ loaded: false, url: undefined });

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
      geometryLock?: boolean;
      /** When true, run the instruction through the parametric compiler (/api/prompt/compile)
       *  and render with the dense optimised prompt. The human instruction is still what's
       *  cached and persisted. Fails open: on any error the raw instruction is used. */
      compile?: boolean;
      /** Prior-version context handed to the compiler for material continuity. */
      projectContext?: string;
      /**
       * Surgical delta loop: a painted mask (white-on-transparent PNG data URL). When set, the
       * render routes to the masked-fill model — only this region changes — and the mask is
       * persisted into the version's edit_recipe so the edit can be reopened/replayed.
       */
      maskDataUrl?: string;
      /** Natural pixel size of the mask, stored with the recipe. */
      maskSize?: { width: number; height: number };
      /**
       * Best-of-N: fan out across multiple models in one pass, but persist + show ONLY the QC
       * winner (no compare grid). This is the "one perfect shot" default — no regenerate loop.
       */
      bestOf?: boolean;
      referenceImageUrls?: string[];
      appendResults?: boolean;
      generatorId?: string;
      batchId?: string;
      generatorLabel?: string;
      /** Explicit source override. When omitted, derived from batchId (board/compare/revise). */
      source?: "revise" | "board" | "compare" | "final";
    }) => {
      setStatus("generating");
      if (opts.generatorId) {
        setCandidates((prev) =>
          opts.appendResults ? prev : prev.filter((c) => c.generatorId !== opts.generatorId),
        );
      } else if (!opts.appendResults) {
        setCandidates([]);
      }
      setError(null);

      // Cache check: reuse an existing ready version with same parent + instruction.
      // (Reference-image edits bypass this — see findCachedVersion.)
      const cachedVersions =
        queryClient.getQueryData<{ versions: RenderVersion[] }>(["project", projectId])
          ?.versions ?? [];
      // Masked (surgical) edits are unique per painted region — never serve them from cache.
      const cached = opts.maskDataUrl
        ? null
        : findCachedVersion({
            parentId: opts.parentVersionId,
            instruction: opts.instruction,
            resolution: opts.resolution ?? "draft",
            versions: cachedVersions,
            referenceImageUrls: opts.referenceImageUrls,
          });
      if (cached) {
        // Surface the cached render as a candidate so the studio card shows a result
        // on a cache hit instead of looking empty (the viewer alone would update).
        if (opts.generatorId && cached.signedUrl) {
          const cachedUrl = cached.signedUrl;
          const cachedId = `cache-${cached.id}`;
          setCandidates((prev) =>
            prev.some((c) => c.id === cachedId)
              ? prev
              : [
                  ...prev,
                  {
                    id: cachedId,
                    runId: cachedId,
                    generatorId: opts.generatorId,
                    modelId: cached.model_used ?? "cached",
                    imageUrl: cachedUrl,
                    prompt: opts.instruction,
                    score: normalizeQcScore(cached.qc_score) ?? undefined,
                    returnedAtMs: 0,
                    gradedAtMs: 0,
                  },
                ],
          );
        }
        setStatus("done");
        return { version: cached, passedThreshold: (cached.qc_score ?? 0) >= 0.75 };
      }

      try {
        const startedAt = Date.now();
        const runId = `${startedAt}-${Math.random().toString(36).slice(2)}`;

        // Parametric compiler: turn the human instruction into a dense, material-specific
        // prompt before rendering. Fails open — the route never hard-fails (deterministic
        // fallback) but a network error here also just keeps the raw instruction.
        let renderInstruction = opts.instruction;
        if (opts.compile) {
          try {
            const cr = await fetch("/api/prompt/compile", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                rawInput: opts.instruction,
                inputKind,
                geometryLock: opts.geometryLock ?? true,
                projectContext: opts.projectContext,
              }),
            });
            if (cr.ok) {
              const { prompt } = (await cr.json()) as { prompt?: { optimizedFluxPrompt?: string } };
              if (prompt?.optimizedFluxPrompt) renderInstruction = prompt.optimizedFluxPrompt;
            }
          } catch {
            /* keep raw instruction */
          }
        }

        // Surgical delta loop: upload the painted mask so fal can fetch it (data: URLs aren't
        // fetchable). A failed upload would silently fall back to a full re-render, which is
        // worse than surfacing the error — so let it throw into the catch below.
        let maskImageUrl: string | undefined;
        if (opts.maskDataUrl) maskImageUrl = await uploadMaskToFal(opts.maskDataUrl);

        // Data flywheel: apply the project's trained style LoRA (flux adapters only). Fetched
        // once per project, cached, and fail-open — a missing/failed lookup just skips it.
        if (!loraRef.current.loaded) {
          try {
            const lr = await fetch(`/api/projects/${projectId}/lora`);
            loraRef.current = {
              loaded: true,
              url: lr.ok ? ((await lr.json()) as { loraUrl?: string }).loraUrl ?? undefined : undefined,
            };
          } catch {
            loraRef.current = { loaded: true, url: undefined };
          }
        }

        const out = await orchestrate(
          {
            instruction: renderInstruction,
            inputType: inputKind,
            maskImageUrl,
            loraUrl: loraRef.current.url,
            // Default to 'cost' (single cheapest model). Quality fan-out is an explicit opt-in.
            mode: opts.mode ?? "cost",
            resolution: opts.resolution ?? "draft",
            sourceImageUrl: opts.sourceImageUrl,
            aspectRatio: opts.aspectRatio,
            seedreamSize: opts.seedreamSize,
            models: opts.models,
            geometryLock: opts.geometryLock,
            referenceImageUrls: opts.referenceImageUrls,
          },
          {
            onModelProgress: (modelId, status, queuePosition) => {
              const id = `${runId}-${modelId}`;
              setCandidates((prev) => {
                const placeholder: LiveCandidate = {
                  id,
                  runId,
                  generatorId: opts.generatorId,
                  modelId,
                  imageUrl: "",
                  prompt: opts.instruction,
                  queueStatus: status,
                  queuePosition,
                };
                return prev.some((c) => c.id === id)
                  ? prev.map((c) => (c.id === id ? { ...c, queueStatus: status, queuePosition } : c))
                  : [...prev, placeholder];
              });
            },
            onCandidate: (r) =>
              setCandidates((prev) => {
                const id = `${runId}-${r.modelId}`;
                const next: LiveCandidate = {
                  id,
                  runId,
                  generatorId: opts.generatorId,
                  modelId: r.modelId,
                  imageUrl: r.imageUrl,
                  prompt: opts.instruction,
                  queueStatus: undefined,
                  queuePosition: undefined,
                  returnedAtMs: Date.now() - startedAt,
                };
                return prev.some((c) => c.id === id)
                  ? prev.map((c) => (c.id === id ? { ...c, ...next } : c))
                  : [...prev, next];
              }),
            onGraded: (g) =>
              setCandidates((prev) =>
                prev.map((c) =>
                  c.runId === runId && c.modelId === g.modelId
                    ? {
                        ...c,
                        score: normalizeQcScore(g.qc.score) ?? undefined,
                        gradedAtMs: Date.now() - startedAt,
                      }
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

        // Compare mode: multiple models both returned → persist every candidate so
        // the compare grid survives a page refresh (non-winners are saved too, grouped
        // under a shared batch_id so VersionTimeline can cluster them).
        // Best-of-N (bestOf) skips this: it fanned out for quality but only the winner is
        // kept, so it falls through to the single-winner save path below.
        if (out.candidates.length > 1 && !opts.bestOf) {
          type SaveOk  = { ok: true;  version: RenderVersion; isWinner: boolean };
          type SaveErr = { ok: false; status: number; body: { error?: string }; isWinner: boolean };
          type SaveOutcome = SaveOk | SaveErr;

          const runBatchId = opts.batchId ?? crypto.randomUUID();
          const runSource  = opts.source ?? (opts.batchId ? "board" : "compare");

          const outcomes = await Promise.all<SaveOutcome>(
            out.candidates.map(async (candidate): Promise<SaveOutcome> => {
              const isWinner = candidate.modelId === out.winner!.modelId;
              const r = await fetch("/api/versions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  projectId,
                  parentVersionId: opts.parentVersionId,
                  instruction: opts.instruction,
                  modelUsed: candidate.modelId,
                  qcScore: candidate.qc.score,
                  falImageUrl: candidate.imageUrl,
                  costUsd: candidate.costUsd,
                  passedThreshold: isWinner ? (out.passedThreshold as boolean) : false,
                  resolution: opts.resolution ?? "draft",
                  aspectRatio: opts.aspectRatio,
                  seedreamSize: opts.seedreamSize,
                  batchId: runBatchId,
                  generatorLabel: opts.generatorLabel,
                  source: runSource,
                  isWinner,
                }),
              });
              if (!r.ok) {
                const body = await r.json().catch(() => ({})) as { error?: string };
                return { ok: false, status: r.status, body, isWinner };
              }
              return { ok: true, version: (await r.json()) as RenderVersion, isWinner };
            }),
          );

          const winnerOutcome = outcomes.find((o) => o.isWinner);
          if (!winnerOutcome) {
            setStatus("error");
            setError("save_failed");
            return null;
          }
          if (!winnerOutcome.ok) {
            setStatus("error");
            const { status, body } = winnerOutcome as SaveErr;
            if (body.error === "daily_spend_cap_exceeded" || status === 402) setError("daily_cap");
            else if (body.error === "resolution_exceeded" || status === 403) setError("resolution_exceeded");
            else setError("save_failed");
            return null;
          }

          const savedVersions = outcomes
            .filter((o): o is SaveOk => o.ok)
            .map((o) => o.version);
          queryClient.setQueryData<{ versions: RenderVersion[] }>(["project", projectId], (cur) => {
            if (!cur) return cur;
            const newIds = new Set(savedVersions.map((v) => v.id));
            return { ...cur, versions: [...cur.versions.filter((v) => !newIds.has(v.id)), ...savedVersions] };
          });
          await queryClient.invalidateQueries({ queryKey: ["project", projectId] });
          void queryClient.invalidateQueries({ queryKey: ["spend"] }); // refresh header budget badge
          setStatus("done");
          return { version: (winnerOutcome as SaveOk).version, passedThreshold: out.passedThreshold as boolean };
        }

        // Single model (or compare where only one model succeeded) — existing path.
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
            aspectRatio: opts.aspectRatio,
            seedreamSize: opts.seedreamSize,
            batchId: opts.batchId,
            generatorLabel: opts.generatorLabel,
            source: opts.source ?? (opts.batchId ? "board" : "revise"),
            // Persist the painted selection so the surgical edit can be reopened/replayed.
            editRecipe: opts.maskDataUrl
              ? {
                  ...defaultRecipe(),
                  mask: {
                    dataUrl: opts.maskDataUrl,
                    width: opts.maskSize?.width ?? 0,
                    height: opts.maskSize?.height ?? 0,
                    invert: false,
                    feather: 0,
                  },
                }
              : undefined,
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

        const version = await res.json() as RenderVersion;
        queryClient.setQueryData<{ versions: RenderVersion[] }>(["project", projectId], (current) => {
          if (!current) return current;
          const withoutDuplicate = current.versions.filter((v) => v.id !== version.id);
          return { ...current, versions: [...withoutDuplicate, version] };
        });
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
        if (msg.includes("timed out")) {
          setStatus("error");
          setError("model_timeout");
          return null;
        }
        setStatus("error");
        setError("unknown");
        return null;
      }
    },
    [projectId, inputKind, queryClient],
  );

  const removeCandidate = useCallback((id: string) => {
    setCandidates((prev) => prev.filter((c) => c.id !== id));
  }, []);

  return { generate, status, candidates, error, removeCandidate };
}
