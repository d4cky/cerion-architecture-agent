import { fal } from "@/lib/falClient";
import type { GenerationInput, InputType, ModelQueueStatus, ModelResult, Resolution } from "./types";
import type { QueueStatus } from "@fal-ai/client";
import { readImageSize } from "./imageSize";
import { MODEL_SPECS, ALL_SUBMIT_IDS, specById, type ModelSpec } from "./models/registry";

// Models live in ./models/registry.ts — add or swap one THERE and everything below follows.
// Clarity is the only fal model not in the registry: it never runs in the browser (the enhance
// route calls it server-side), so it needs no adapter, allowlist entry or display name.
const CLARITY_UPSCALER = "fal-ai/clarity-upscaler";

const MODEL_TIMEOUT_MS = Number(process.env.NEXT_PUBLIC_MODEL_TIMEOUT_MS ?? 90_000);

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

export interface UpscaleResult {
  modelId: string;
  imageUrl: string;
  latencyMs: number;
  costUsd: number;
}

/**
 * Build the fal request payload for a given model. Delegates to the model's spec, so every
 * schema quirk lives beside the model it belongs to. Exported for unit testing.
 *
 * Throws on an unknown id: `run()` only ever passes an id resolved from a spec, so an unknown
 * one is a bug, and sending a guessed payload to an unrecognised endpoint is precisely what the
 * registry exists to prevent.
 */
export function buildModelInput(
  modelId: string,
  input: GenerationInput,
): Record<string, unknown> {
  const spec = specById(modelId);
  if (!spec) throw new Error(`buildModelInput: unknown model ${modelId}`);
  return spec.buildInput(input);
}

// clarity-upscaler rejects outputs above 32 megapixels (px / 1024²). Pick the
// largest factor (capped at 2×) that keeps the result under that ceiling, so the
// enhance step never 422s on already-large renders. 0.97 leaves rounding headroom.
const UPSCALE_MAX_MEGAPIXELS = 32;
const UPSCALE_MAX_FACTOR = 2;

export function safeUpscaleFactor(size: { w: number; h: number } | null): number {
  if (!size || size.w <= 0 || size.h <= 0) return UPSCALE_MAX_FACTOR;
  const maxPixels = UPSCALE_MAX_MEGAPIXELS * 1024 * 1024;
  const fitFactor = Math.sqrt(maxPixels / (size.w * size.h)) * 0.97;
  return Math.max(1, Math.min(UPSCALE_MAX_FACTOR, fitFactor));
}

export async function upscaleImage(
  imageUrl: string,
  onProgress?: (status: ModelQueueStatus, queuePosition?: number) => void,
): Promise<UpscaleResult> {
  const startedAt = Date.now();
  const modelId = CLARITY_UPSCALER;
  const upscaleFactor = safeUpscaleFactor(await readImageSize(imageUrl));
  const request = fal.subscribe(modelId, {
    input: { image_url: imageUrl, upscale_factor: upscaleFactor },
    startTimeout: Math.round(MODEL_TIMEOUT_MS / 1000),
    onQueueUpdate: (update: QueueStatus) => {
      if (update.status === "IN_QUEUE") {
        onProgress?.("IN_QUEUE", (update as { queue_position?: number }).queue_position);
      } else if (update.status === "IN_PROGRESS") {
        onProgress?.("IN_PROGRESS");
      }
    },
  });
  const res = (await withModelTimeout(request, modelId, 5 * 60 * 1000)) as {
    data?: { image?: { url: string }; images?: { url: string }[] };
    image?: { url: string };
    images?: { url: string }[];
  };
  const outputUrl =
    res?.data?.image?.url ??
    res?.image?.url ??
    res?.data?.images?.[0]?.url ??
    res?.images?.[0]?.url;
  if (!outputUrl) throw new Error(`${modelId}: no image in response`);
  return { modelId, imageUrl: outputUrl, latencyMs: Date.now() - startedAt, costUsd: UPSCALE_COST_USD };
}

const UPSCALE_COST_USD = 0.12;

/**
 * Queue-based upscale. Submitting returns immediately with a request id; the caller
 * polls `pollUpscale` until it completes. This keeps each serverless invocation short
 * (~1s) instead of holding a function open for the whole multi-minute 4K render.
 */
export async function submitUpscale(imageUrl: string): Promise<{ modelId: string; requestId: string }> {
  const modelId = CLARITY_UPSCALER;
  const upscaleFactor = safeUpscaleFactor(await readImageSize(imageUrl));
  const submitted = await fal.queue.submit(modelId, {
    input: { image_url: imageUrl, upscale_factor: upscaleFactor },
  });
  return { modelId, requestId: submitted.request_id };
}

export type UpscalePoll =
  | { status: "pending" }
  | { status: "done"; imageUrl: string; costUsd: number }
  | { status: "error"; error: string };

/** Check a queued upscale; when COMPLETED, fetch and return the output image url. */
export async function pollUpscale(modelId: string, requestId: string): Promise<UpscalePoll> {
  const status = await fal.queue.status(modelId, { requestId, logs: false });
  if (status.status !== "COMPLETED") return { status: "pending" };

  const res = (await fal.queue.result(modelId, { requestId })) as {
    data?: { image?: { url: string }; images?: { url: string }[] };
  };
  const outputUrl = res?.data?.image?.url ?? res?.data?.images?.[0]?.url;
  if (!outputUrl) return { status: "error", error: `${modelId}: no image in response` };
  return { status: "done", imageUrl: outputUrl, costUsd: UPSCALE_COST_USD };
}

/** Resolve runtime endpoint variants that share one UI adapter (e.g. Nano text vs edit). */
export function resolveRuntimeModelId(modelId: string, input: GenerationInput): string {
  return specById(modelId)?.resolveRuntimeId?.(input) ?? modelId;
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

async function run(
  modelId: string,
  input: GenerationInput,
  costUsd: number,
  onProgress?: (status: ModelQueueStatus, queuePosition?: number) => void,
): Promise<ModelResult> {
  const startedAt = Date.now();
  const runtimeModelId = resolveRuntimeModelId(modelId, input);
  try {
    // timeout (ms) = client-side wait limit; the SDK docs note it's "not enforced" currently
    // so we omit it and rely on withModelTimeout below as the sole safety net.
    // startTimeout (seconds) = how long fal will hold the request in queue before cancelling.
    const request = fal.subscribe(runtimeModelId, {
      input: buildModelInput(runtimeModelId, input),
      startTimeout: Math.round(MODEL_TIMEOUT_MS / 1000),
      onQueueUpdate: (update: QueueStatus) => {
        if (update.status === "IN_QUEUE") {
          onProgress?.("IN_QUEUE", (update as { queue_position?: number }).queue_position);
        } else if (update.status === "IN_PROGRESS") {
          onProgress?.("IN_PROGRESS");
        }
      },
    });
    // Local safety net: 5-minute hard cap so the UI never hangs indefinitely.
    const res = (await withModelTimeout(request, runtimeModelId, 5 * 60 * 1000)) as {
      data?: { images?: { url: string }[] };
      images?: { url: string }[];
    };
    const imageUrl = res?.data?.images?.[0]?.url ?? res?.images?.[0]?.url;
    if (!imageUrl) throw new Error(`${runtimeModelId}: no image in response`);
    return { modelId: runtimeModelId, imageUrl, latencyMs: Date.now() - startedAt, costUsd };
  } catch (e: unknown) {
    if (e instanceof Error) {
      const body = (e as { body?: { detail?: unknown; error?: unknown } }).body;
      // Extract fal ValidationError body.detail (string or Pydantic array of field errors)
      const detail = body?.detail;
      if (typeof detail === "string" && detail.length > 0) throw new Error(`${modelId}: ${detail}`);
      if (Array.isArray(detail) && detail.length > 0) {
        const msgs = (detail as { msg?: string }[]).map((d) => d.msg ?? "").filter(Boolean);
        if (msgs.length > 0) throw new Error(`${modelId}: ${msgs.join("; ")}`);
      }
      // Surface our own proxy's error code (e.g. spend_cap_exceeded_per_user, resolution_exceeded,
      // rate_limited) so the UI can classify it precisely instead of showing "all models failed".
      if (typeof body?.error === "string" && body.error.length > 0) throw new Error(`${modelId}: ${body.error}`);
      throw e;
    }
    throw new Error(`${modelId}: request failed`);
  }
}

/** Wrap a spec with the fal call. The orchestrator keeps consuming ModelAdapter unchanged. */
function toAdapter(spec: ModelSpec): ModelAdapter {
  return {
    id: spec.id,
    supports: spec.supports,
    estimateCostUsd: () => spec.costUsd,
    generate: (input, onProgress) => run(spec.id, input, spec.costUsd, onProgress),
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
export const fluxControlCanny = adapterById("fal-ai/flux-control-lora-canny");
export const fluxControlDepth = adapterById("fal-ai/flux-control-lora-depth");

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

// Longest first so `/nano-banana-pro/edit` can't be matched by the shorter `/nano-banana-pro`.
const SUBMIT_IDS_BY_LENGTH = [...ALL_SUBMIT_IDS].sort((a, b) => b.length - a.length);
const PRICIEST_USD = Math.max(...MODEL_SPECS.map((s) => s.costUsd));

/**
 * Estimate the USD cost of a fal model call from its queue target URL/path. Used by the fal
 * proxy to record spend at the trusted server chokepoint, independent of what the client later
 * reports. Prices from the registry — the same constant the UI estimate uses.
 *
 * An unrecognised path can no longer reach here: the proxy allowlist matches exact submit ids
 * and rejects everything else before spend is recorded. The priciest-model fallback stays as
 * defence in depth, so that if the two ever drift the cap is over-charged, never under.
 */
export function estimateCostForFalTarget(target: string): number {
  const path = target.toLowerCase();
  const match = SUBMIT_IDS_BY_LENGTH.find((id) => path.includes(id.toLowerCase()));
  return match ? (specById(match)?.costUsd ?? PRICIEST_USD) : PRICIEST_USD;
}
