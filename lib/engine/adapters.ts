import { fal } from "@/lib/falClient";
import type { AspectRatio, GenerationInput, InputType, ModelResult, Resolution, SeedreamImageSize } from "./types";

const MODELS = {
  nanoBananaPro: "fal-ai/nano-banana-pro/edit",
  seedream45: "fal-ai/bytedance/seedream/v4.5/edit",
  // TODO: re-add GPT Image 2 once slug confirmed (see CC-G)
} as const;

export interface ModelAdapter {
  id: string;
  supports: (t: InputType) => boolean;
  estimateCostUsd: (r: Resolution) => number;
  generate: (input: GenerationInput) => Promise<ModelResult>;
}

function nanoRatioParam(r: AspectRatio | undefined): Record<string, unknown> {
  return r ? { aspect_ratio: r } : {};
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
    ? nanoRatioParam(input.aspectRatio)
    : modelId.includes("seedream")
      ? seedreamSizeParam(input.seedreamSize, input.aspectRatio)
      : {};

  return { ...base, ...sizeParams };
}

async function run(modelId: string, input: GenerationInput, costUsd: number): Promise<ModelResult> {
  const startedAt = Date.now();
  try {
    const res = (await fal.subscribe(modelId, { input: buildModelInput(modelId, input) })) as {
      data?: { images?: { url: string }[] };
      images?: { url: string }[];
    };
    const imageUrl = res?.data?.images?.[0]?.url ?? res?.images?.[0]?.url;
    if (!imageUrl) throw new Error(`${modelId}: no image in response`);
    return { modelId, imageUrl, latencyMs: Date.now() - startedAt, costUsd };
  } catch (e: unknown) {
    const detail = (e as { body?: { detail?: string } })?.body?.detail;
    if (typeof detail === "string" && detail.length > 0) throw new Error(detail);
    if (e instanceof Error) throw e;
    throw new Error(`${modelId}: request failed`);
  }
}

export const nanoBananaPro: ModelAdapter = {
  id: MODELS.nanoBananaPro,
  supports: () => true,
  estimateCostUsd: () => 0.15,
  generate: (i) => run(MODELS.nanoBananaPro, i, 0.15),
};

export const seedream45: ModelAdapter = {
  id: MODELS.seedream45,
  supports: (t) => t !== "text_in_image",
  estimateCostUsd: () => 0.03,
  generate: (i) => run(MODELS.seedream45, i, 0.03),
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
