import "server-only";
import type { AspectRatio, GenerationInput, SeedreamImageSize } from "../types";
import type { ProviderName, ProviderRequest } from "./types";
import { ENHANCE_STEP } from "../models/registry";

/**
 * Where each model actually runs, and the request schema it wants. Server-only: this is the one
 * file that knows which host serves which model. The product speaks in neutral keys
 * (`lib/engine/models/registry.ts`); the gateway looks the key up here.
 *
 * Re-hosting a model = change its `provider` and `endpoint`/`build` here. Nothing else moves.
 */

/** Context the gateway resolves server-side and the browser never sees. */
export interface RouteContext {
  /** Weights of the project's trained house style, for models that take one. */
  styleUrl?: string;
}

export interface ModelRoute {
  provider: ProviderName;
  /** Endpoint for this input (some models split text-to-image and edit across two). */
  endpoint: (input: GenerationInput) => string;
  build: (input: GenerationInput, ctx: RouteContext) => Record<string, unknown>;
}

// ── Framing maps: each model's closest supported value for our aspect ratios ─────────────────

// Ideogram v2 accepts a subset of ratios — map our internal values to the closest supported one.
const ASPECT_TO_IDEOGRAM: Record<AspectRatio, string> = {
  "auto": "1:1", "1:1": "1:1", "5:4": "4:3", "4:5": "3:4", "4:3": "4:3", "3:4": "3:4",
  "3:2": "3:2", "2:3": "2:3", "16:9": "16:9", "9:16": "9:16", "21:9": "16:10",
};

// Fallback: when no seedreamSize is set, map the aspectRatio to the closest Seedream preset.
const ASPECT_TO_SEEDREAM: Partial<Record<AspectRatio, SeedreamImageSize>> = {
  "1:1": "square_hd", "5:4": "square_hd", "4:5": "portrait_4_3", "4:3": "landscape_4_3",
  "3:4": "portrait_4_3", "3:2": "landscape_4_3", "2:3": "portrait_16_9",
  "16:9": "landscape_16_9", "9:16": "portrait_16_9", "21:9": "landscape_16_9", "auto": "auto_2K",
};

// The structural models' `image_size` takes the same named presets as Seedream minus auto_*.
const ASPECT_TO_STRUCTURAL: Record<AspectRatio, string> = {
  "auto": "landscape_4_3", "1:1": "square_hd", "5:4": "square_hd", "4:5": "portrait_4_3",
  "4:3": "landscape_4_3", "3:4": "portrait_4_3", "3:2": "landscape_4_3",
  "2:3": "portrait_16_9", "16:9": "landscape_16_9", "9:16": "portrait_16_9", "21:9": "landscape_16_9",
};

/** prompt + num_images, plus the source and reference images when there are any. */
function baseInput(input: GenerationInput): Record<string, unknown> {
  const base: Record<string, unknown> = { prompt: input.instruction, num_images: 1 };
  const imageUrls = [input.sourceImageUrl, ...(input.referenceImageUrls ?? [])].filter(
    (u): u is string => Boolean(u),
  );
  if (imageUrls.length > 0) base.image_urls = imageUrls;
  return base;
}

/** Shared by the two structural-conditioning models; only the strength differs. */
function structuralInput(input: GenerationInput, ctx: RouteContext, strength: number): Record<string, unknown> {
  const params: Record<string, unknown> = {
    prompt: input.instruction,
    control_lora_image_url: input.sourceImageUrl,
    control_lora_strength: strength,
    num_inference_steps: 28, // fast draft/iteration throughput
    num_images: 1,
    output_format: "png",
    enable_safety_checker: true,
  };
  if (input.aspectRatio) params.image_size = ASPECT_TO_STRUCTURAL[input.aspectRatio];
  if (ctx.styleUrl) params.loras = [{ path: ctx.styleUrl, scale: 1 }];
  return params;
}

// ── Routes, keyed by the neutral model key ────────────────────────────────────────────────────

export const MODEL_ROUTES: Record<string, ModelRoute> = {
  "nano-banana-pro": {
    provider: "fal",
    // The edit endpoint requires image_urls; without a source image we submit to the
    // text-to-image endpoint instead. Same model, same price, same display name.
    endpoint: (input) => (input.sourceImageUrl ? "fal-ai/nano-banana-pro/edit" : "fal-ai/nano-banana-pro"),
    build: (input) => ({
      ...baseInput(input),
      // No "auto" in this model's enum — omit it so the model keeps the source aspect (edit) or
      // picks its default (text-to-image). Sending "auto" would 422 the request.
      ...(input.aspectRatio && input.aspectRatio !== "auto" ? { aspect_ratio: input.aspectRatio } : {}),
      // The model's own resolution enum, not the app's draft/final labels.
      resolution: input.resolution === "final" ? "4K" : "1K",
      output_format: "png",
    }),
  },
  "seedream-4.5": {
    provider: "fal",
    endpoint: () => "fal-ai/bytedance/seedream/v4.5/edit",
    build: (input) => {
      const preset = input.seedreamSize ?? (input.aspectRatio ? ASPECT_TO_SEEDREAM[input.aspectRatio] : undefined);
      return { ...baseInput(input), ...(preset ? { image_size: preset } : {}) };
    },
  },
  "ideogram-v2": {
    provider: "fal",
    endpoint: () => "fal-ai/ideogram/v2",
    // Text-to-image only, different schema — no image_urls, no num_images.
    build: (input) => ({
      prompt: input.instruction,
      aspect_ratio: input.aspectRatio ? ASPECT_TO_IDEOGRAM[input.aspectRatio] : "1:1",
      style: "realistic",
      expand_prompt: false, // use exact prompt — precision matters for architectural briefs
    }),
  },
  // Lines are authoritative for lineart, so pin hard (0.85).
  "structural-lines": {
    provider: "fal",
    endpoint: () => "fal-ai/flux-control-lora-canny",
    build: (input, ctx) => structuralInput(input, ctx, 0.85),
  },
  // Depth leaves a little freedom to interpret massing into materials and light (0.7).
  "structural-depth": {
    provider: "fal",
    endpoint: () => "fal-ai/flux-control-lora-depth",
    build: (input, ctx) => structuralInput(input, ctx, 0.7),
  },
  // paste_back keeps everything outside the mask pixel-identical.
  "surgical-fill": {
    provider: "fal",
    endpoint: () => "fal-ai/flux-lora-fill",
    build: (input, ctx) => {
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
      if (ctx.styleUrl) params.loras = [{ path: ctx.styleUrl, scale: 1 }];
      return params;
    },
  },
};

/** The concrete request for one model call. Throws on a key with no route — that's a bug. */
export function requestFor(modelKey: string, input: GenerationInput, ctx: RouteContext = {}): ProviderRequest & { provider: ProviderName } {
  const route = MODEL_ROUTES[modelKey];
  if (!route) throw new Error(`catalog: no route for model ${modelKey}`);
  return { provider: route.provider, endpoint: route.endpoint(input), input: route.build(input, ctx) };
}

// ── 4K enhance ────────────────────────────────────────────────────────────────────────────────

// The upscaler rejects outputs above 32 megapixels (px / 1024²). Pick the largest factor (capped
// at 2×) that keeps the result under that ceiling, so the enhance step never 422s on
// already-large renders. 0.97 leaves rounding headroom.
const UPSCALE_MAX_MEGAPIXELS = 32;
const UPSCALE_MAX_FACTOR = 2;

export function safeUpscaleFactor(size: { w: number; h: number } | null): number {
  if (!size || size.w <= 0 || size.h <= 0) return UPSCALE_MAX_FACTOR;
  const maxPixels = UPSCALE_MAX_MEGAPIXELS * 1024 * 1024;
  const fitFactor = Math.sqrt(maxPixels / (size.w * size.h)) * 0.97;
  return Math.max(1, Math.min(UPSCALE_MAX_FACTOR, fitFactor));
}

export const ENHANCE_ROUTE = {
  key: ENHANCE_STEP.id,
  provider: "fal" as ProviderName,
  endpoint: "fal-ai/clarity-upscaler",
  build: (imageUrl: string, size: { w: number; h: number } | null) => ({
    image_url: imageUrl,
    upscale_factor: safeUpscaleFactor(size),
  }),
};

// ── Free-tier resolution cap ──────────────────────────────────────────────────────────────────

const DRAFT_MAX_PIXELS = 1024 * 1024;

/**
 * True when a built request stays within draft resolution. Checked on the final payload, so it
 * holds whatever the model's own size vocabulary is: a `resolution` tier above 1K, or a named /
 * WxH `image_size` above the draft cap, is a final-quality render.
 */
export function withinDraftCap(input: Record<string, unknown>): boolean {
  const b = input as { image_size?: unknown; resolution?: unknown };
  if (typeof b.resolution === "string") {
    const tier = b.resolution.toUpperCase();
    if (tier === "2K" || tier === "4K") return false;
  }
  if (typeof b.image_size === "string") {
    if (b.image_size === "auto_4K" || b.image_size === "auto_2K") return false;
    const m = b.image_size.match(/(\d+)x(\d+)/);
    if (m) return Number(m[1]) * Number(m[2]) <= DRAFT_MAX_PIXELS;
  }
  return true;
}
