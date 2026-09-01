// Pure logic for the generation studio's generator cards: types, model helpers, status badge
// mapping and the submit-options builder shared by "run one" and "run all" (previously two
// hand-maintained copies in GenerationStudioPanel that could drift apart).
import type { AspectRatio, Mode, SeedreamImageSize } from "@/lib/engine/types";
import type { CardStatus } from "@/lib/board/runner";

export interface StudioGenerateOptions {
  mode?: Mode;
  aspectRatio?: AspectRatio;
  seedreamSize?: SeedreamImageSize;
  models?: string[];
  geometryLock?: boolean;
  /** Run the instruction through the parametric compiler before rendering. */
  compile?: boolean;
  /** Surgical delta loop: painted mask (PNG data URL) + its natural pixel size. */
  maskDataUrl?: string;
  maskSize?: { width: number; height: number };
  /** Best-of-N: fan out across models, keep only the QC winner (no compare grid). */
  bestOf?: boolean;
  appendResults?: boolean;
  generatorId?: string;
  batchId?: string;
  generatorLabel?: string;
  /** Reference/style images the model should draw from (sent as image_urls). */
  referenceImageUrls?: string[];
}

export type GeneratorStatus = "idle" | "running" | "done" | "error";

export interface ImageGenerator {
  id: string;
  name: string;
  prompt: string;
  /** One or more models to run. One = a single render; several = a side-by-side comparison. */
  modelIds: string[];
  aspectRatio: AspectRatio;
  seedreamSize: SeedreamImageSize;
  /** Structured brief tags (materials, lighting, camera, custom keywords) composed into the prompt. */
  brief: string[];
  /** Reference/style images (signed URLs) the model draws from, plus a display name. */
  referenceImages: { url: string; name: string }[];
  status: GeneratorStatus;
}

export function freshStyleId(): string {
  return `style-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function freshGeneratorId(): string {
  return `generator-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export const SEEDREAM_TO_ASPECT: Partial<Record<SeedreamImageSize, AspectRatio>> = {
  square_hd: "1:1",
  square: "1:1",
  portrait_4_3: "3:4",
  portrait_16_9: "9:16",
  landscape_4_3: "4:3",
  landscape_16_9: "16:9",
  auto_2K: "auto",
  auto_4K: "auto",
};

export function isNano(id: string) { return id.includes("nano-banana-pro"); }
export function isSeedream(id: string) { return id.includes("seedream"); }
export function isIdeogram(id: string) { return id.includes("ideogram"); }

/** The generator's selected models, filtered to those valid for the current mode; never empty. */
export function validModelIds(generator: ImageGenerator, supportedIds: string[], fallbackId?: string): string[] {
  const valid = generator.modelIds.filter((id) => supportedIds.includes(id));
  return valid.length > 0 ? valid : [fallbackId ?? ""].filter(Boolean);
}

/**
 * Pinned models the current workflow cannot run. `validModelIds` drops these silently, so the UI
 * needs them by name to explain the swap ("Ideogram can't edit an existing render").
 */
export function droppedModelIds(modelIds: string[], supportedIds: string[]): string[] {
  return modelIds.filter((id) => !supportedIds.includes(id));
}

/**
 * Toggle one model in a generator's selection.
 *
 * The "never empty" guard counts only models the current workflow can actually run. A stale id
 * held for a different workflow must not stand in for a visible pick: if it did, deselecting the
 * last visible model would leave the filtered set empty and `validModelIds` would silently
 * substitute its fallback — surfacing a model the user never chose. Stale ids are otherwise kept
 * so the pick returns when the workflow switches back.
 */
export function toggleModelId(modelIds: string[], modelId: string, supportedIds: string[]): string[] {
  const next = modelIds.includes(modelId)
    ? modelIds.filter((id) => id !== modelId)
    : [...modelIds, modelId];
  const visible = next.filter((id) => supportedIds.includes(id));
  return visible.length > 0 ? next : modelIds;
}

/**
 * Options for one generator run — the single source shared by "Generate image" and
 * "Generate all". Comparing (2+ models) switches to quality mode, uses the seedream-derived
 * aspect ratio so all models render the same framing, and honours the best-of toggle.
 */
export function buildSubmitOptions(
  generator: ImageGenerator,
  p: {
    modelIds: string[];
    geometryLock?: boolean;
    compile: boolean;
    bestOf: boolean;
    batchId?: string;
    generatorLabel?: string;
  },
): StudioGenerateOptions {
  const comparing = p.modelIds.length > 1;
  return {
    mode: comparing ? "quality" : "cost",
    aspectRatio: comparing
      ? (SEEDREAM_TO_ASPECT[generator.seedreamSize] ?? generator.aspectRatio)
      : generator.aspectRatio,
    seedreamSize: generator.seedreamSize,
    models: p.modelIds,
    geometryLock: p.geometryLock,
    compile: p.compile,
    bestOf: comparing && p.bestOf,
    referenceImageUrls: generator.referenceImages.map((r) => r.url),
    generatorId: generator.id,
    ...(p.batchId ? { batchId: p.batchId, generatorLabel: p.generatorLabel } : {}),
  };
}

export function statusBadge(
  cardStatus: CardStatus | undefined,
  generatorStatus: GeneratorStatus,
): { label: string; cls: string } {
  const s = cardStatus ?? generatorStatus;
  if (s === "running" || s === "generating") return { label: "Generating…", cls: "bg-cerion-accent/10 text-cerion-accent ring-cerion-accent/25" };
  if (s === "queued") return { label: "Queued", cls: "bg-amber-50 text-amber-700 ring-amber-200" };
  if (s === "done") return { label: "Done", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" };
  if (s === "error" || s === "failed") return { label: "Failed", cls: "bg-red-50 text-red-700 ring-red-200" };
  return { label: "Ready", cls: "bg-neutral-100 text-neutral-600 ring-neutral-200" };
}

export function truncatePrompt(text: string, max = 72) {
  const t = text.trim();
  if (t.length <= max) return t || "No prompt yet — tap to write one";
  return `${t.slice(0, max)}…`;
}
