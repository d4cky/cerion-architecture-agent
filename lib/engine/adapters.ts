import { fal } from "@/lib/falClient";
import type { GenerationInput, InputType, ModelResult, Resolution } from "./types";

// VERIFY all slugs at https://fal.ai/models before Phase 3 acceptance.
const MODELS = {
  nanoBananaPro: "fal-ai/nano-banana-pro", // Gemini 3 Pro Image: realism + edit consistency leader
  gptImage15: "fal-ai/gpt-image-1.5", // text-in-image + instruction following
  seedream45: "fal-ai/seedream/v4.5", // cheap fast drafts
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
    image_size: input.resolution === "final" ? "2048x2048" : "1024x1024",
  };
  if (input.sourceImageUrl) payload.image_url = input.sourceImageUrl; // edit mode
  return payload;
}

async function run(modelId: string, input: GenerationInput, costUsd: number): Promise<ModelResult> {
  const startedAt = Date.now();
  const res = (await fal.subscribe(modelId, { input: buildInput(input) })) as {
    data?: { images?: { url: string }[] };
    images?: { url: string }[];
  };
  // VERIFY: response path differs per model.
  const imageUrl = res?.data?.images?.[0]?.url ?? res?.images?.[0]?.url;
  if (!imageUrl) throw new Error(`${modelId}: no image in response`);
  return { modelId, imageUrl, latencyMs: Date.now() - startedAt, costUsd };
}

export const nanoBananaPro: ModelAdapter = {
  id: MODELS.nanoBananaPro,
  supports: () => true,
  estimateCostUsd: (r) => (r === "final" ? 0.14 : 0.06),
  generate: (i) => run(MODELS.nanoBananaPro, i, i.resolution === "final" ? 0.14 : 0.06),
};

export const gptImage15: ModelAdapter = {
  id: MODELS.gptImage15,
  supports: (t) => t === "text_in_image" || t === "photoreal_edit",
  estimateCostUsd: (r) => (r === "final" ? 0.13 : 0.01),
  generate: (i) => run(MODELS.gptImage15, i, i.resolution === "final" ? 0.13 : 0.01),
};

export const seedream45: ModelAdapter = {
  id: MODELS.seedream45,
  supports: (t) => t !== "text_in_image",
  estimateCostUsd: () => 0.04,
  generate: (i) => run(MODELS.seedream45, i, 0.04),
};

// Add or swap models HERE only. The orchestrator never changes.
export const ALL_ADAPTERS: ModelAdapter[] = [nanoBananaPro, gptImage15, seedream45];
