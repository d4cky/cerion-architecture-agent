// Pure logic for the generate loop (hooks/useGenerateLoop.ts): failure classification and the
// live-candidate list reducers. Extracted so the money-path state machine is unit-testable —
// the hook itself stays a thin React shell around these.
import type { ModelQueueStatus } from "@/lib/engine/types";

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

export function classifyOrchestrationFailure(failures?: string[]): LoopError {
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

/** Map a failed POST /api/versions response to a user-facing loop error. */
export function classifySaveFailure(status: number, body: { error?: string }): LoopError {
  if (body.error === "daily_spend_cap_exceeded" || status === 402) return "daily_cap";
  if (body.error === "resolution_exceeded" || status === 403) return "resolution_exceeded";
  return "save_failed";
}

/** Map an error thrown mid-loop (adapter/mask upload) to a user-facing loop error. */
export function classifyThrownError(message: string): LoopError {
  if (message.includes("resolution_exceeded")) return "resolution_exceeded";
  if (message.includes("timed out")) return "model_timeout";
  return "unknown";
}

/** Starting a run: clear previous results for this generator (or everything for a global run). */
export function resetCandidatesForRun(
  prev: LiveCandidate[],
  opts: { generatorId?: string; appendResults?: boolean },
): LiveCandidate[] {
  if (opts.generatorId) {
    return opts.appendResults ? prev : prev.filter((c) => c.generatorId !== opts.generatorId);
  }
  return opts.appendResults ? prev : [];
}

/** Queue progress: upsert a placeholder card (or update its queue state) for a model still running. */
export function upsertProgressCandidate(
  prev: LiveCandidate[],
  p: {
    runId: string;
    generatorId?: string;
    modelId: string;
    prompt?: string;
    queueStatus: ModelQueueStatus;
    queuePosition?: number;
  },
): LiveCandidate[] {
  const id = `${p.runId}-${p.modelId}`;
  if (prev.some((c) => c.id === id)) {
    return prev.map((c) => (c.id === id ? { ...c, queueStatus: p.queueStatus, queuePosition: p.queuePosition } : c));
  }
  return [
    ...prev,
    {
      id,
      runId: p.runId,
      generatorId: p.generatorId,
      modelId: p.modelId,
      imageUrl: "",
      prompt: p.prompt,
      queueStatus: p.queueStatus,
      queuePosition: p.queuePosition,
    },
  ];
}

/** Image landed: upsert the candidate with its URL and clear queue state. */
export function upsertReadyCandidate(
  prev: LiveCandidate[],
  p: {
    runId: string;
    generatorId?: string;
    modelId: string;
    prompt?: string;
    imageUrl: string;
    returnedAtMs: number;
  },
): LiveCandidate[] {
  const id = `${p.runId}-${p.modelId}`;
  const next: LiveCandidate = {
    id,
    runId: p.runId,
    generatorId: p.generatorId,
    modelId: p.modelId,
    imageUrl: p.imageUrl,
    prompt: p.prompt,
    queueStatus: undefined,
    queuePosition: undefined,
    returnedAtMs: p.returnedAtMs,
  };
  return prev.some((c) => c.id === id)
    ? prev.map((c) => (c.id === id ? { ...c, ...next } : c))
    : [...prev, next];
}

/** QC landed: attach the score to the matching run+model candidate. */
export function applyGradeToCandidates(
  prev: LiveCandidate[],
  p: { runId: string; modelId: string; score?: number; gradedAtMs: number },
): LiveCandidate[] {
  return prev.map((c) =>
    c.runId === p.runId && c.modelId === p.modelId ? { ...c, score: p.score, gradedAtMs: p.gradedAtMs } : c,
  );
}

/** Cache hit: surface the cached render as a candidate card (idempotent by id). */
export function appendCachedCandidate(prev: LiveCandidate[], candidate: LiveCandidate): LiveCandidate[] {
  return prev.some((c) => c.id === candidate.id) ? prev : [...prev, candidate];
}
