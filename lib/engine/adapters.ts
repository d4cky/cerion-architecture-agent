import { fal } from "@/lib/falClient";
import type { AspectRatio, GenerationInput, InputType, ModelQueueStatus, ModelResult, Resolution, SeedreamImageSize } from "./types";
import type { QueueStatus } from "@fal-ai/client";

const MODELS = {
  nanoBananaProText: "fal-ai/nano-banana-pro",
  nanoBananaPro: "fal-ai/nano-banana-pro/edit",
  seedream45: "fal-ai/bytedance/seedream/v4.5/edit",
  // TODO: re-add GPT Image 2 once slug confirmed (see CC-G)
} as const;

const MODEL_TIMEOUT_MS = Number(process.env.NEXT_PUBLIC_MODEL_TIMEOUT_MS ?? 90_000);

export interface ModelAdapter {
  id: string;
  supports: (t: InputType) => boolean;
  estimateCostUsd: (r: Resolution) => number;
  generate: (
    input: GenerationInput,
    onProgress?: (status: ModelQueueStatus, queuePosition?: number) => void,
  ) => Promise<ModelResult>;
}

function nanoRatioParam(r: AspectRatio | undefined): Record<string, unknown> {
  return r ? { aspect_ratio: r } : {};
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

/** Build the fal request payload for a given model. Exported for unit testing. */
export function buildModelInput(
  modelId: string,
  input: GenerationInput,
): Record<string, unknown> {
  const base: Record<string, unknown> = {
    prompt: input.instruction,
    num_images: 1,
  };
  if (input.sourceImageUrl) base.image_urls = [input.sourceImageUrl];

  const sizeParams = modelId.includes("nano-banana-pro")
    ? { ...nanoRatioParam(input.aspectRatio), ...nanoResolutionParam(input.resolution), output_format: "png" }
    : modelId.includes("seedream")
      ? seedreamSizeParam(input.seedreamSize, input.aspectRatio)
      : {};

  return { ...base, ...sizeParams };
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
      // Extract fal ValidationError body.detail (string or Pydantic array of field errors)
      const detail = (e as { body?: { detail?: unknown } }).body?.detail;
      if (typeof detail === "string" && detail.length > 0) throw new Error(`${modelId}: ${detail}`);
      if (Array.isArray(detail) && detail.length > 0) {
        const msgs = (detail as { msg?: string }[]).map((d) => d.msg ?? "").filter(Boolean);
        if (msgs.length > 0) throw new Error(`${modelId}: ${msgs.join("; ")}`);
      }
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
  supports: (t) => t !== "text_to_image",
  estimateCostUsd: () => 0.03,
  generate: (i, onProgress) => run(MODELS.seedream45, i, 0.03, onProgress),
};

// Add or swap models HERE only. The orchestrator never changes.
export const ALL_ADAPTERS: ModelAdapter[] = [nanoBananaPro, seedream45];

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
