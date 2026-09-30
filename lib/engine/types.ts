export type Mode = "quality" | "latency" | "cost";
export type InputType = "photoreal_edit" | "lineart_render" | "massing_render" | "text_to_image";
export type Resolution = "draft" | "final";

/** Output framing. Each model maps it to the closest ratio it supports. */
export type AspectRatio =
  | "auto"
  | "1:1" | "5:4" | "4:5"
  | "4:3" | "3:4"
  | "3:2" | "2:3"
  | "16:9" | "9:16"
  | "21:9";

/** Seedream 4.5 size presets, exposed as the studio's secondary size picker. */
export type SeedreamImageSize =
  | "square_hd"
  | "square"
  | "portrait_4_3"
  | "portrait_16_9"
  | "landscape_4_3"
  | "landscape_16_9"
  | "auto_2K"
  | "auto_4K";

export interface GenerationInput {
  instruction: string;
  inputType: InputType;
  mode: Mode;
  resolution: Resolution;
  sourceImageUrl?: string;
  /** Nano Banana Pro aspect_ratio. */
  aspectRatio?: AspectRatio;
  /** Seedream image_size preset. When set takes priority over aspectRatio for Seedream. */
  seedreamSize?: SeedreamImageSize;
  /** If set, use exactly these adapter IDs instead of mode-based selection. */
  models?: string[];
  /** When true (default for edits), instruct the model to preserve existing geometry. */
  geometryLock?: boolean;
  /** Additional reference images for edit-capable models. */
  referenceImageUrls?: string[];
  /**
   * Surgical delta loop: a white-on-transparent mask URL (on our CDN). When set, the loop
   * routes to the masked-fill model — only the masked region regenerates, everything else is
   * pasted back untouched, preserving perspective and composition.
   */
  maskImageUrl?: string;
  /** Optional seed for reproducible regeneration of the masked region. */
  seed?: number;
  /**
   * Data-flywheel moat: the project whose trained house style should apply. The engine resolves
   * the style server-side (the browser never sees where it is stored) and applies it to the
   * models that take one, so drafts inherit the firm's look automatically.
   */
  styleProjectId?: string;
}

export interface ModelResult {
  modelId: string;
  imageUrl: string; // our CDN in the browser; a short-lived provider URL server-side — persist before storing
  latencyMs: number;
  costUsd: number;
}

export interface QcDimensions {
  adherence: number;     // did the output make the requested change?
  consistency: number;   // geometry/layout/identity preserved vs source (1.0 when N/A)
  realism: number;       // believable materials, lighting, perspective
  artifact_free: number; // no warping, duplicate objects, garbled text
  format: number;        // frame fills cleanly, no bad crop
}

export interface QcVerdict {
  score: number; // 0..1 — weighted aggregate with veto gate
  pass: boolean;
  reasons: string[];
  dimensions?: QcDimensions; // present when decomposed scoring was used
}

export interface GradedResult extends ModelResult {
  qc: QcVerdict;
}

export interface OrchestrationOutput {
  winner: GradedResult | null;
  candidates: GradedResult[]; // sorted by score desc
  totalCostUsd: number;
  retries: number;
  passedThreshold: boolean;
  /** Set when every model threw — first messages help debug (billing, proxy, etc.). */
  failures?: string[];
  /** True when an image was produced but QC could not score it (saved as a soft draft). */
  qcUnavailable?: boolean;
}

export type ModelQueueStatus = "IN_QUEUE" | "IN_PROGRESS";

// Progressive callbacks -> the UI paints as results arrive (perceived latency ~ one model).
export interface OrchestrateCallbacks {
  onCandidate?: (r: ModelResult) => void; // image landed
  onGraded?: (r: GradedResult) => void;   // QC scored (non-blocking)
  /** Fires as the engine queue status changes: IN_QUEUE (with position) → IN_PROGRESS. */
  onModelProgress?: (modelId: string, status: ModelQueueStatus, queuePosition?: number) => void;
}
