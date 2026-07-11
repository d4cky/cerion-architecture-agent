import { fal } from "@/lib/falClient";
import type { AspectRatio, GenerationInput, InputType, ModelQueueStatus, ModelResult, Resolution, SeedreamImageSize } from "./types";
import type { QueueStatus } from "@fal-ai/client";
import { readImageSize } from "./imageSize";

const MODELS = {
  nanoBananaProText: "fal-ai/nano-banana-pro",
  nanoBananaPro: "fal-ai/nano-banana-pro/edit",
  seedream45: "fal-ai/bytedance/seedream/v4.5/edit",
  ideogramV2: "fal-ai/ideogram/v2",
  clarityUpscaler: "fal-ai/clarity-upscaler",
  // Spatial geometry engine: structural conditioning so revisions can't warp walls.
  // Canny pins line drawings; depth pins massing models / photos.
  fluxControlCanny: "fal-ai/flux-control-lora-canny",
  fluxControlDepth: "fal-ai/flux-control-lora-depth",
  // Surgical delta loop: masked inpainting. paste_back keeps everything outside the mask
  // pixel-identical, so a localized revision can't disturb the rest of the composition.
  fluxFill: "fal-ai/flux-lora-fill",
} as const;

// control_lora_strength = how hard the structure is pinned (1 = max). Canny lines are
// authoritative for lineart, so pin hard; depth gives a little freedom to interpret massing
// into materials/lighting without warping the spatial planes.
const CONTROL_LORA_STRENGTH: Record<string, number> = {
  [MODELS.fluxControlCanny]: 0.85,
  [MODELS.fluxControlDepth]: 0.7,
};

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

// Ideogram v2 accepts a subset of ratios — map our internal values to the closest supported one.
const ASPECT_TO_IDEOGRAM: Record<AspectRatio, string> = {
  "auto":  "1:1",
  "1:1":   "1:1",
  "5:4":   "4:3",
  "4:5":   "3:4",
  "4:3":   "4:3",
  "3:4":   "3:4",
  "3:2":   "3:2",
  "2:3":   "2:3",
  "16:9":  "16:9",
  "9:16":  "9:16",
  "21:9":  "16:10",
};

function nanoRatioParam(r: AspectRatio | undefined): Record<string, unknown> {
  // Nano's aspect_ratio enum has no "auto" — omit it so the model keeps the source aspect
  // (edit) or picks its default (text-to-image). Sending "auto" would 422 the request.
  return r && r !== "auto" ? { aspect_ratio: r } : {};
}

function nanoResolutionParam(r: Resolution): Record<string, unknown> {
  // Nano Banana Pro expects fal's own resolution enum, not the app's draft/final labels.
  return { resolution: r === "final" ? "4K" : "1K" };
}

// Fallback: when no seedreamSize is set, map the aspectRatio to the closest Seedream preset.
const ASPECT_TO_SEEDREAM: Partial<Record<AspectRatio, SeedreamImageSize>> = {
  "1:1":  "square_hd",
  "5:4":  "square_hd",
  "4:5":  "portrait_4_3",
  "4:3":  "landscape_4_3",
  "3:4":  "portrait_4_3",
  "3:2":  "landscape_4_3",
  "2:3":  "portrait_16_9",
  "16:9": "landscape_16_9",
  "9:16": "portrait_16_9",
  "21:9": "landscape_16_9",
  "auto": "auto_2K",
};

function seedreamSizeParam(
  size: SeedreamImageSize | undefined,
  ratio: AspectRatio | undefined,
): Record<string, unknown> {
  const preset = size ?? (ratio ? ASPECT_TO_SEEDREAM[ratio] : undefined);
  return preset ? { image_size: preset } : {};
}

// flux-control-lora `image_size` accepts the same named presets as Seedream minus the
// auto_* tiers. Map our aspect ratios onto the closest one; default keeps draft-tier size.
const ASPECT_TO_FLUX: Record<AspectRatio, string> = {
  "auto":  "landscape_4_3",
  "1:1":   "square_hd",
  "5:4":   "square_hd",
  "4:5":   "portrait_4_3",
  "4:3":   "landscape_4_3",
  "3:4":   "portrait_4_3",
  "3:2":   "landscape_4_3",
  "2:3":   "portrait_16_9",
  "16:9":  "landscape_16_9",
  "9:16":  "portrait_16_9",
  "21:9":  "landscape_16_9",
};

/** Build the fal request payload for a given model. Exported for unit testing. */
export function buildModelInput(
  modelId: string,
  input: GenerationInput,
): Record<string, unknown> {
  // Ideogram v2: text-to-image only, different schema — no image_urls, no num_images.
  if (modelId === MODELS.ideogramV2) {
    return {
      prompt: input.instruction,
      aspect_ratio: input.aspectRatio ? ASPECT_TO_IDEOGRAM[input.aspectRatio] : "1:1",
      style: "realistic",
      expand_prompt: false, // use exact prompt — precision matters for architectural briefs
    };
  }

  // flux-control-lora (canny/depth): structural conditioning. Distinct schema — the source
  // image is the control image (`control_lora_image_url`), not an `image_urls` edit input,
  // and structure is held by `control_lora_strength` rather than a guidance window.
  if (modelId.includes("flux-control-lora")) {
    const params: Record<string, unknown> = {
      prompt: input.instruction,
      control_lora_image_url: input.sourceImageUrl,
      control_lora_strength: CONTROL_LORA_STRENGTH[modelId] ?? 0.75,
      num_inference_steps: 28, // fast draft/iteration throughput
      num_images: 1,
      output_format: "png",
      enable_safety_checker: true,
    };
    if (input.aspectRatio) params.image_size = ASPECT_TO_FLUX[input.aspectRatio];
    if (input.loraUrl) params.loras = [{ path: input.loraUrl, scale: 1 }];
    return params;
  }

  // flux-lora-fill: masked inpainting for the surgical delta loop. The source render is the
  // base (`image_url`), the painted selection is the `mask_url`. paste_back guarantees the
  // unmasked region is restored exactly — no drift in perspective, materials, or layout.
  if (modelId === MODELS.fluxFill) {
    const params: Record<string, unknown> = {
      prompt: input.instruction,
      image_url: input.sourceImageUrl,
      mask_url: input.maskImageUrl,
      num_inference_steps: 28,
      num_images: 1,
      output_format: "png",
      paste_back: true,
      enable_safety_checker: true,
    };
    if (typeof input.seed === "number") params.seed = input.seed;
    if (input.loraUrl) params.loras = [{ path: input.loraUrl, scale: 1 }];
    return params;
  }

  const base: Record<string, unknown> = {
    prompt: input.instruction,
    num_images: 1,
  };
  const imageUrls = [input.sourceImageUrl, ...(input.referenceImageUrls ?? [])].filter(
    (u): u is string => Boolean(u),
  );
  if (imageUrls.length > 0) base.image_urls = imageUrls;

  const sizeParams = modelId.includes("nano-banana-pro")
    ? { ...nanoRatioParam(input.aspectRatio), ...nanoResolutionParam(input.resolution), output_format: "png" }
    : modelId.includes("seedream")
      ? seedreamSizeParam(input.seedreamSize, input.aspectRatio)
      : {};

  return { ...base, ...sizeParams };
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
  const modelId = MODELS.clarityUpscaler;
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
  const modelId = MODELS.clarityUpscaler;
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

/** Resolve runtime endpoint variants that share one UI adapter. */
export function resolveRuntimeModelId(modelId: string, input: GenerationInput): string {
  if (modelId === MODELS.nanoBananaPro) {
    // Nano edit requires image_urls. Without a source image, use Nano's text-to-image endpoint.
    return input.sourceImageUrl ? MODELS.nanoBananaPro : MODELS.nanoBananaProText;
  }
  return modelId;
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

export const nanoBananaPro: ModelAdapter = {
  id: MODELS.nanoBananaPro,
  supports: () => true,
  estimateCostUsd: () => 0.15,
  generate: (i, onProgress) => run(MODELS.nanoBananaPro, i, 0.15, onProgress),
};

export const seedream45: ModelAdapter = {
  id: MODELS.seedream45,
  // Excluded from pure text-to-image (no source). Once a source image exists (post-first-gen
  // in text_to_image, or always in edit modes) it's fully eligible.
  supports: (t, hasSource) => t !== "text_to_image" || !!hasSource,
  estimateCostUsd: () => 0.03,
  generate: (i, onProgress) => run(MODELS.seedream45, i, 0.03, onProgress),
};

export const ideogramV2: ModelAdapter = {
  id: MODELS.ideogramV2,
  // Only for the initial text-to-image step (no source image). Once a source image exists,
  // Ideogram gives way to edit-capable models (Nano, Seedream).
  supports: (t, hasSource) => t === "text_to_image" && !hasSource,
  estimateCostUsd: () => 0.08,
  generate: (i, onProgress) => run(MODELS.ideogramV2, i, 0.08, onProgress),
};

// Spatial geometry engine. Each requires a source image (the control image) and is gated to
// the input type whose structure it conditions on: canny → line drawings, depth → massing/photo.
export const fluxControlCanny: ModelAdapter = {
  id: MODELS.fluxControlCanny,
  supports: (t, hasSource) => t === "lineart_render" && !!hasSource,
  estimateCostUsd: () => 0.05,
  generate: (i, onProgress) => run(MODELS.fluxControlCanny, i, 0.05, onProgress),
};

export const fluxControlDepth: ModelAdapter = {
  id: MODELS.fluxControlDepth,
  // Bound to the "Render a massing model" workflow — NOT generic photoreal edits (where it
  // rebuilds the scene from depth and underperforms proven edit models).
  supports: (t, hasSource) => t === "massing_render" && !!hasSource,
  estimateCostUsd: () => 0.05,
  generate: (i, onProgress) => run(MODELS.fluxControlDepth, i, 0.05, onProgress),
};

// Surgical delta loop. Never part of the generic fan-out (supports() is always false): it's
// only ever selected by selectAdapters' mask guard when a maskImageUrl is present, because it
// requires a mask to do anything meaningful.
export const fluxFill: ModelAdapter = {
  id: MODELS.fluxFill,
  supports: () => false,
  estimateCostUsd: () => 0.05,
  generate: (i, onProgress) => run(MODELS.fluxFill, i, 0.05, onProgress),
};

// Add or swap models HERE only. The orchestrator never changes.
export const ALL_ADAPTERS: ModelAdapter[] = [
  nanoBananaPro,
  seedream45,
  ideogramV2,
  fluxControlCanny,
  fluxControlDepth,
  fluxFill,
];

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

/**
 * Estimate the USD cost of a fal model call from its queue target URL/path. Used by the fal proxy
 * to record spend at the trusted server chokepoint, independent of what the client later reports.
 * Reuses the adapter cost constants (single source of truth) and is conservative: an unrecognised
 * model path falls back to the priciest adapter so the cap can never be undercharged. Resolution
 * is not encoded in the submit path, so this uses each adapter's flat (resolution-agnostic) rate.
 */
export function estimateCostForFalTarget(target: string): number {
  const path = target.toLowerCase();
  const exact = ALL_ADAPTERS.find((a) => path.includes(a.id.toLowerCase()));
  if (exact) return exact.estimateCostUsd("draft");
  // Fall back on the model family (submit ids like nano text differ from the edit adapter id).
  if (path.includes("nano-banana-pro")) return nanoBananaPro.estimateCostUsd("draft");
  if (path.includes("seedream")) return seedream45.estimateCostUsd("draft");
  if (path.includes("ideogram")) return ideogramV2.estimateCostUsd("draft");
  if (path.includes("flux-control-lora") || path.includes("flux-lora")) return fluxFill.estimateCostUsd("draft");
  return nanoBananaPro.estimateCostUsd("draft"); // conservative default = most expensive model
}
