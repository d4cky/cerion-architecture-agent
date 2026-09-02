/**
 * The model catalog — one spec object per model, and the only place a model is defined.
 *
 * Adding or swapping a model means editing this file and nothing else: the adapter list, the
 * proxy allowlist, the ledger's price table, the display name and the studio's secondary
 * controls are all derived from these specs.
 *
 * This module is deliberately **fal-free**. `lib/fal/proxyAllowlist.ts` feeds the edge-runtime
 * ping route, and `lib/ui/modelLabel.ts` is imported by client components, so pulling the fal
 * SDK in here would drag it into both. Generation itself lives in `lib/engine/adapters.ts`,
 * which wraps each spec with the fal call.
 */
import type { AspectRatio, GenerationInput, InputType, SeedreamImageSize } from "../types";

export type ModelControl = "aspectRatio" | "seedreamSize";

/**
 * `retired` models stay in the registry forever: historical `render_versions.model_used` rows
 * still need a correct label and price long after the model is unselectable.
 */
export type ModelStatus = "stable" | "labs" | "retired";

export interface ModelSpec {
  /** Canonical submit id — also the adapter id and the id persisted in `model_used`. */
  id: string;
  /** Other submit ids that are the same model (e.g. Nano's text-to-image endpoint). */
  aliases?: string[];
  /** Queue status/result URLs truncate the endpoint id to `<owner>/<alias>`. */
  pollRoot: string;
  /** Display name. Keyed to exact ids so a new version never inherits this one's name. */
  label: string;
  status: ModelStatus;
  /** USD per generation. Single source of truth for the UI estimate and the spend ledger. */
  costUsd: number;
  supports: (t: InputType, hasSource?: boolean) => boolean;
  buildInput: (input: GenerationInput) => Record<string, unknown>;
  /** Endpoint actually submitted to, when it depends on the input. Defaults to `id`. */
  resolveRuntimeId?: (input: GenerationInput) => string;
  /** Secondary pickers the studio shows when this model is the single selection. */
  controls: ModelControl[];
  /** Eligible for the generic multi-model fan-out (false = only ever picked deliberately). */
  fanOut: boolean;
  /** Workflows this model leads by default. */
  defaultFor?: InputType[];
  /** Version links, for the upgrade runbook and saved-style migration. */
  supersedes?: string;
  supersededBy?: string;
}

// ── Shared input helpers ──────────────────────────────────────────────────────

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

// flux-control-lora `image_size` accepts the same named presets as Seedream minus the auto_* tiers.
const ASPECT_TO_FLUX: Record<AspectRatio, string> = {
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
function controlLoraInput(input: GenerationInput, strength: number): Record<string, unknown> {
  const params: Record<string, unknown> = {
    prompt: input.instruction,
    control_lora_image_url: input.sourceImageUrl,
    control_lora_strength: strength,
    num_inference_steps: 28, // fast draft/iteration throughput
    num_images: 1,
    output_format: "png",
    enable_safety_checker: true,
  };
  if (input.aspectRatio) params.image_size = ASPECT_TO_FLUX[input.aspectRatio];
  if (input.loraUrl) params.loras = [{ path: input.loraUrl, scale: 1 }];
  return params;
}

// ── The catalog ───────────────────────────────────────────────────────────────

export const MODEL_SPECS: ModelSpec[] = [
  {
    id: "fal-ai/nano-banana-pro/edit",
    // Nano's edit endpoint requires image_urls; without a source image we submit to the
    // text-to-image endpoint instead. Same model, same price, same display name.
    aliases: ["fal-ai/nano-banana-pro"],
    pollRoot: "fal-ai/nano-banana-pro",
    label: "Nano Banana Pro",
    status: "stable",
    costUsd: 0.15,
    supports: () => true,
    controls: ["aspectRatio"],
    fanOut: true,
    resolveRuntimeId: (input) =>
      input.sourceImageUrl ? "fal-ai/nano-banana-pro/edit" : "fal-ai/nano-banana-pro",
    buildInput: (input) => ({
      ...baseInput(input),
      // Nano's aspect_ratio enum has no "auto" — omit it so the model keeps the source aspect
      // (edit) or picks its default (text-to-image). Sending "auto" would 422 the request.
      ...(input.aspectRatio && input.aspectRatio !== "auto" ? { aspect_ratio: input.aspectRatio } : {}),
      // Nano expects fal's own resolution enum, not the app's draft/final labels.
      resolution: input.resolution === "final" ? "4K" : "1K",
      output_format: "png",
    }),
  },
  {
    id: "fal-ai/bytedance/seedream/v4.5/edit",
    pollRoot: "fal-ai/bytedance",
    label: "Seedream 4.5",
    status: "stable",
    costUsd: 0.03,
    // Excluded from pure text-to-image (no source). Once a source image exists (post-first-gen
    // in text_to_image, or always in edit modes) it's fully eligible.
    supports: (t, hasSource) => t !== "text_to_image" || !!hasSource,
    controls: ["seedreamSize"],
    fanOut: true,
    buildInput: (input) => {
      const preset = input.seedreamSize ?? (input.aspectRatio ? ASPECT_TO_SEEDREAM[input.aspectRatio] : undefined);
      return { ...baseInput(input), ...(preset ? { image_size: preset } : {}) };
    },
  },
  {
    id: "fal-ai/ideogram/v2",
    pollRoot: "fal-ai/ideogram",
    label: "Ideogram v2",
    status: "stable",
    costUsd: 0.08,
    // Only for the initial text-to-image step. Once a source image exists, Ideogram gives way
    // to edit-capable models (Nano, Seedream).
    supports: (t, hasSource) => t === "text_to_image" && !hasSource,
    controls: ["aspectRatio"],
    fanOut: true,
    // Text-to-image only, different schema — no image_urls, no num_images.
    buildInput: (input) => ({
      prompt: input.instruction,
      aspect_ratio: input.aspectRatio ? ASPECT_TO_IDEOGRAM[input.aspectRatio] : "1:1",
      style: "realistic",
      expand_prompt: false, // use exact prompt — precision matters for architectural briefs
    }),
  },
  {
    // Spatial geometry engine: structural conditioning so revisions can't warp walls.
    // Canny lines are authoritative for lineart, so pin hard (0.85).
    id: "fal-ai/flux-control-lora-canny",
    pollRoot: "fal-ai/flux-control-lora-canny",
    label: "Structural Lines",
    status: "stable",
    costUsd: 0.05,
    supports: (t, hasSource) => t === "lineart_render" && !!hasSource,
    controls: [],
    // Opt-in only: underperforms as a blanket default, so it never joins a generic fan-out.
    fanOut: false,
    defaultFor: ["lineart_render"],
    buildInput: (input) => controlLoraInput(input, 0.85),
  },
  {
    // Depth gives a little freedom to interpret massing into materials/lighting without
    // warping the spatial planes (0.7). Bound to massing — NOT generic photoreal edits, where
    // it rebuilds the scene from depth and underperforms proven edit models.
    id: "fal-ai/flux-control-lora-depth",
    pollRoot: "fal-ai/flux-control-lora-depth",
    label: "Structural Depth",
    status: "stable",
    costUsd: 0.05,
    supports: (t, hasSource) => t === "massing_render" && !!hasSource,
    controls: [],
    fanOut: false,
    defaultFor: ["massing_render"],
    buildInput: (input) => controlLoraInput(input, 0.7),
  },
  {
    // Surgical delta loop: masked inpainting. paste_back keeps everything outside the mask
    // pixel-identical, so a localized revision can't disturb the rest of the composition.
    // supports() is always false — selectAdapters' mask guard is the only thing that picks it.
    id: "fal-ai/flux-lora-fill",
    pollRoot: "fal-ai/flux-lora-fill",
    label: "Surgical Fill",
    status: "stable",
    costUsd: 0.05,
    supports: () => false,
    controls: [],
    fanOut: false,
    buildInput: (input) => {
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
    },
  },
];

// ── Derived lookups ───────────────────────────────────────────────────────────

/** Every submit id the browser may call, aliases included. Drives the proxy allowlist. */
export const ALL_SUBMIT_IDS: string[] = MODEL_SPECS.flatMap((s) => [s.id, ...(s.aliases ?? [])]);

/** Deduplicated queue-poll roots. Drives the proxy allowlist's poll matching. */
export const POLL_ROOTS: string[] = [...new Set(MODEL_SPECS.map((s) => s.pollRoot))];

const BY_ID = new Map<string, ModelSpec>(
  MODEL_SPECS.flatMap((s) => [s.id, ...(s.aliases ?? [])].map((id) => [id, s] as const)),
);

/** Exact-id lookup — never a substring match, so a new version can't resolve to this one. */
export function specById(id: string | null | undefined): ModelSpec | undefined {
  return id ? BY_ID.get(id) : undefined;
}

/**
 * Models the studio may offer for a workflow. Retired models are excluded from selection but
 * stay in the registry, so `specById` and `labelFor` still resolve the renders they produced.
 * `specs` is injectable so the retirement contract can be tested before a model is retired.
 */
export function specsFor(
  inputType: InputType,
  hasSource: boolean,
  specs: ModelSpec[] = MODEL_SPECS,
): ModelSpec[] {
  return specs.filter((s) => s.status !== "retired" && s.supports(inputType, hasSource));
}

/**
 * Display name for a model id. Known ids get their spec's exact label; anything else — a model
 * we never shipped, or one whose spec was deleted rather than retired — falls back to a
 * readable form of the path rather than borrowing another model's name.
 */
export function labelFor(id: string | null | undefined): string {
  if (!id) return "";
  const spec = specById(id);
  if (spec) return spec.label;
  return id.includes("/") ? id.split("/").slice(-2).join(" ") : id;
}
