import { fal } from "@/lib/falClient";
import type { GenerationInput, InputType, ModelResult, Resolution } from "./types";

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

function buildInput(input: GenerationInput) {
  const payload: Record<string, unknown> = {
    prompt: input.instruction,
    num_images: 1,
  };
  if (input.sourceImageUrl) payload.image_urls = [input.sourceImageUrl];
  return payload;
}

async function run(modelId: string, input: GenerationInput, costUsd: number): Promise<ModelResult> {
  const startedAt = Date.now();
  try {
    const res = (await fal.subscribe(modelId, { input: buildInput(input) })) as {
      data?: { images?: { url: string }[] };
      images?: { url: string }[];
    };
    const imageUrl = res?.data?.images?.[0]?.url ?? res?.images?.[0]?.url;
    if (!imageUrl) throw new Error(`${modelId}: no image in response`);
    return { modelId, imageUrl, latencyMs: Date.now() - startedAt, costUsd };
  } catch (e: unknown) {
    // Surface fal's message (e.g. exhausted balance) instead of a generic failure.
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
