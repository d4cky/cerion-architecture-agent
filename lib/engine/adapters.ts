import type { GenerationInput, InputType, ModelQueueStatus, ModelResult, Resolution } from "./types";
import { MODEL_SPECS, type ModelSpec } from "./models/registry";

// Models live in ./models/registry.ts — add or swap one THERE and everything below follows.
// These adapters are what the browser runs: each model call goes through our engine gateway
// (/api/engine/jobs) by neutral key, and comes back as a URL on our own CDN. Where the model
// actually runs is decided server-side (lib/engine/providers/catalog.ts). Server-side callers use
// lib/engine/serverAdapters.ts instead.

const MODEL_TIMEOUT_MS = Number(process.env.NEXT_PUBLIC_MODEL_TIMEOUT_MS ?? 90_000);
/** Hard cap on one model call end to end, so the UI never hangs indefinitely. */
const RUN_TIMEOUT_MS = 5 * 60 * 1000;

export interface ModelAdapter {
  id: string;
  /** hasSourceImage: true when the generation has an existing image as input. */
  supports: (t: InputType, hasSourceImage?: boolean) => boolean;
  estimateCostUsd: (r: Resolution) => number;
  generate: (
    input: GenerationInput,
    onProgress?: (status: ModelQueueStatus, queuePosition?: number) => void,
  ) => Promise<ModelResult>;
}

export function withModelTimeout<T>(
  promise: Promise<T>,
  modelId: string,
  timeoutMs = MODEL_TIMEOUT_MS,
): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      globalThis.setTimeout(
        () => reject(new Error(`${modelId}: timed out after ${Math.round(timeoutMs / 1000)}s`)),
        timeoutMs,
      );
    }),
  ]);
}

/** Only what a model reads — the gateway rejects anything else. */
function jobInput(input: GenerationInput) {
  return {
    instruction: input.instruction,
    inputType: input.inputType,
    resolution: input.resolution,
    sourceImageUrl: input.sourceImageUrl,
    referenceImageUrls: input.referenceImageUrls?.length ? input.referenceImageUrls : undefined,
    maskImageUrl: input.maskImageUrl,
    aspectRatio: input.aspectRatio,
    seedreamSize: input.seedreamSize,
    seed: input.seed,
    styleProjectId: input.styleProjectId,
  };
}

const sleep = (ms: number) => new Promise((r) => globalThis.setTimeout(r, ms));

/**
 * Start a job on the gateway and poll it to completion. Errors are thrown as `${key}: ${code}` —
 * the loop classifies them by code (spend_cap…, resolution_exceeded, engine_unavailable, timed out).
 */
export async function runOnGateway(
  modelId: string,
  input: GenerationInput,
  onProgress?: (status: ModelQueueStatus, queuePosition?: number) => void,
  fetcher: typeof fetch = fetch,
): Promise<{ imageUrl: string; latencyMs: number }> {
  const startedAt = Date.now();
  const res = await fetcher("/api/engine/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: modelId, input: jobInput(input) }),
  });
  const started = (await res.json().catch(() => ({}))) as { job?: string; error?: string };
  if (!res.ok || !started.job) throw new Error(`${modelId}: ${started.error ?? `http_${res.status}`}`);
  onProgress?.("IN_QUEUE");

  // Poll quickly at first (most drafts land in seconds), then ease off.
  let wait = 600;
  let transient = 0;
  const deadline = startedAt + RUN_TIMEOUT_MS;
  const queuedDeadline = startedAt + MODEL_TIMEOUT_MS;
  let running = false;
  while (Date.now() < deadline) {
    await sleep(wait);
    wait = Math.min(2000, wait + 200);
    const poll = await fetcher(`/api/engine/jobs/${started.job}`, { cache: "no-store" }).catch(() => null);
    const body = (await poll?.json().catch(() => ({}))) as
      | { status?: string; position?: number; imageUrl?: string; error?: string }
      | undefined;
    if (!poll || !poll.ok) {
      // A blip between us and the engine: keep polling a few times before giving up.
      if (poll && poll.status !== 503) throw new Error(`${modelId}: ${body?.error ?? `http_${poll.status}`}`);
      if (++transient > 5) throw new Error(`${modelId}: ${body?.error ?? "engine_unavailable"}`);
      continue;
    }
    transient = 0;
    if (body?.status === "done" && body.imageUrl) return { imageUrl: body.imageUrl, latencyMs: Date.now() - startedAt };
    if (body?.status === "failed") throw new Error(`${modelId}: ${body.error ?? "generation_failed"}`);
    if (body?.status === "running") {
      running = true;
      onProgress?.("IN_PROGRESS");
    } else {
      // Still queued past the start window: stop waiting rather than hold the loop open.
      if (!running && Date.now() > queuedDeadline) break;
      onProgress?.("IN_QUEUE", body?.position);
    }
  }
  throw new Error(`${modelId}: timed out after ${Math.round((Date.now() - startedAt) / 1000)}s`);
}

/** Wrap a spec as a gateway-backed adapter. The orchestrator consumes ModelAdapter unchanged. */
function toAdapter(spec: ModelSpec): ModelAdapter {
  return {
    id: spec.id,
    supports: spec.supports,
    estimateCostUsd: () => spec.costUsd,
    generate: async (input, onProgress) => {
      const { imageUrl, latencyMs } = await runOnGateway(spec.id, input, onProgress);
      return { modelId: spec.id, imageUrl, latencyMs, costUsd: spec.costUsd };
    },
  };
}

export const ALL_ADAPTERS: ModelAdapter[] = MODEL_SPECS.map(toAdapter);

function adapterById(id: string): ModelAdapter {
  const adapter = ALL_ADAPTERS.find((a) => a.id === id);
  if (!adapter) throw new Error(`adapters: no spec registered for ${id}`);
  return adapter;
}

/**
 * The two structural-conditioning adapters, exported by name because their workflow gating is
 * the engine's most load-bearing invariant and is asserted directly. Every other model is
 * reached through ALL_ADAPTERS or the registry.
 */
export const structuralLines = adapterById("structural-lines");
export const structuralDepth = adapterById("structural-depth");

/** Estimate the cost of one loop iteration across the given model IDs. */
export function estimateLoopCost(opts: {
  modelIds: string[];
  resolution: Resolution;
  count?: number;
}): number {
  const { modelIds, resolution, count = 1 } = opts;
  return ALL_ADAPTERS.filter((a) => modelIds.includes(a.id)).reduce(
    (sum, a) => sum + a.estimateCostUsd(resolution) * count,
    0,
  );
}
