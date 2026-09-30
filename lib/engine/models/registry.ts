/**
 * The model catalog — one spec per model, and the only place the product defines a model.
 *
 * Every model is known by a stable, vendor-neutral key (`nano-banana-pro`, `structural-lines`…).
 * That key is the adapter id, the value persisted in `render_versions.model_used`, the id the
 * browser sends to the engine gateway and the id the spend ledger prices. Where a model is
 * actually run — which provider, which endpoint, which request schema — lives server-side only,
 * in `lib/engine/providers/catalog.ts`, so this module is safe to bundle into the browser and
 * swapping a provider never touches the product.
 *
 * Adding a model: add its spec here and its route in the provider catalog (a test fails if the
 * two ever disagree).
 */
import type { InputType } from "../types";

export type ModelControl = "aspectRatio" | "seedreamSize";

/**
 * `retired` models stay in the registry forever: historical `render_versions.model_used` rows
 * still need a correct label and credit price long after the model is unselectable.
 */
export type ModelStatus = "stable" | "labs" | "retired";

export interface ModelSpec {
  /** Vendor-neutral key — the adapter id, the gateway id and the id persisted in `model_used`. */
  id: string;
  /** Display name. Keyed to exact ids so a new version never inherits this one's name. */
  label: string;
  status: ModelStatus;
  /**
   * What a run costs the user, in credits — the only price the product shows (0036). Our own cost
   * per run lives server-side (./costs.ts), so it never reaches a browser bundle.
   */
  credits: number;
  supports: (t: InputType, hasSource?: boolean) => boolean;
  /** Secondary pickers the studio shows when this model is the single selection. */
  controls: ModelControl[];
  /** Eligible for the generic multi-model fan-out (false = only ever picked deliberately). */
  fanOut: boolean;
  /** Workflows this model leads by default. */
  defaultFor?: InputType[];
  /** Applies the project's trained house style, when one exists. */
  usesHouseStyle?: boolean;
  /**
   * Runs on the plan's daily allowance of included tool runs rather than credits (0035); once the
   * allowance is used up it's charged `credits` like any other model.
   */
  includedInPlan?: boolean;
  /** Version links, for the upgrade runbook and saved-style migration. */
  supersedes?: string;
  supersededBy?: string;
}

// ── The catalog ───────────────────────────────────────────────────────────────

export const MODEL_SPECS: ModelSpec[] = [
  {
    id: "nano-banana-pro",
    label: "Nano Banana Pro",
    status: "stable",
    credits: 15,
    supports: () => true,
    controls: ["aspectRatio"],
    fanOut: true,
  },
  {
    id: "seedream-4.5",
    label: "Seedream 4.5",
    status: "stable",
    credits: 3,
    // Excluded from pure text-to-image (no source). Once a source image exists (post-first-gen
    // in text_to_image, or always in edit modes) it's fully eligible.
    supports: (t, hasSource) => t !== "text_to_image" || !!hasSource,
    controls: ["seedreamSize"],
    fanOut: true,
  },
  {
    id: "ideogram-v2",
    label: "Ideogram v2",
    status: "stable",
    credits: 8,
    // Only for the initial text-to-image step. Once a source image exists, Ideogram gives way
    // to edit-capable models (Nano, Seedream).
    supports: (t, hasSource) => t === "text_to_image" && !hasSource,
    controls: ["aspectRatio"],
    fanOut: true,
  },
  {
    // Spatial geometry engine: structural conditioning so revisions can't warp walls. Line
    // conditioning is authoritative for lineart, so it is pinned hard.
    id: "structural-lines",
    label: "Structural Lines",
    status: "stable",
    credits: 5,
    supports: (t, hasSource) => t === "lineart_render" && !!hasSource,
    controls: [],
    // Opt-in only: underperforms as a blanket default, so it never joins a generic fan-out.
    fanOut: false,
    defaultFor: ["lineart_render"],
    usesHouseStyle: true,
    includedInPlan: true,
  },
  {
    // Depth gives a little freedom to interpret massing into materials/lighting without
    // warping the spatial planes. Bound to massing — NOT generic photoreal edits, where it
    // rebuilds the scene from depth and underperforms proven edit models.
    id: "structural-depth",
    label: "Structural Depth",
    status: "stable",
    credits: 5,
    supports: (t, hasSource) => t === "massing_render" && !!hasSource,
    controls: [],
    fanOut: false,
    defaultFor: ["massing_render"],
    usesHouseStyle: true,
    includedInPlan: true,
  },
  {
    // Surgical delta loop: masked inpainting that keeps everything outside the mask
    // pixel-identical, so a localized revision can't disturb the rest of the composition.
    // supports() is always false — selectAdapters' mask guard is the only thing that picks it.
    id: "surgical-fill",
    label: "Surgical Fill",
    status: "stable",
    credits: 5,
    supports: () => false,
    controls: [],
    fanOut: false,
    usesHouseStyle: true,
    includedInPlan: true,
  },
];

/** The masked-fill model the mask guard routes to. */
export const MASKED_FILL_MODEL = "surgical-fill";

/**
 * Pipeline steps that produce a version but aren't pickable models. Kept apart from MODEL_SPECS
 * so they never show up in pickers, fan-outs or model counts — only in labels and prices.
 */
export const ENHANCE_STEP = { id: "enhance-4k", label: "4K Enhance", credits: 12, includedInPlan: true } as const;

// ── Derived lookups ───────────────────────────────────────────────────────────

const BY_ID = new Map<string, ModelSpec>(MODEL_SPECS.map((s) => [s.id, s] as const));

/** Models and steps that run on the plan's included allowance (see ModelSpec.includedInPlan). */
export const INCLUDED_TOOL_IDS: readonly string[] = [
  ...MODEL_SPECS.filter((s) => s.includedInPlan).map((s) => s.id),
  ...(ENHANCE_STEP.includedInPlan ? [ENHANCE_STEP.id] : []),
];

export const isIncludedTool = (id: string | null | undefined): boolean => !!id && INCLUDED_TOOL_IDS.includes(id);

/**
 * The credits a saved version is shown as costing (Insights, the account page): its model's credit
 * price, or 0 for a plan-included tool. A tool run past the day's allowance was charged its price,
 * but a version doesn't record which, so history counts included tools as included.
 */
export function versionCredits(modelUsed: string | null | undefined): number {
  if (!modelUsed || isIncludedTool(modelUsed)) return 0;
  return creditsFor(modelUsed);
}

/** Credit price of a model or pipeline step; 0 for an unknown id (it can't be run). */
export function creditsFor(id: string | null | undefined): number {
  if (id === ENHANCE_STEP.id) return ENHANCE_STEP.credits;
  return specById(id)?.credits ?? 0;
}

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
 * we never shipped, or one whose spec was deleted rather than retired — falls back to the id
 * itself rather than borrowing another model's name.
 */
export function labelFor(id: string | null | undefined): string {
  if (!id) return "";
  const spec = specById(id);
  if (spec) return spec.label;
  if (id === ENHANCE_STEP.id) return ENHANCE_STEP.label;
  // A path-shaped id predates neutral keys (migration 0031 rewrites them): show its last
  // meaningful segment, never the path it was served from.
  if (id.includes("/")) return id.split("/").filter((s) => s && s !== "edit").pop() ?? id;
  return id;
}
