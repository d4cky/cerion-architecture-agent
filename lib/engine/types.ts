export type Mode = "quality" | "latency" | "cost";
export type InputType = "photoreal_edit" | "lineart_render" | "text_in_image";
export type Resolution = "draft" | "final";
export type AspectRatio = "1:1" | "16:9" | "4:3" | "3:2" | "9:16";

export interface GenerationInput {
  instruction: string;
  inputType: InputType;
  mode: Mode;
  resolution: Resolution;
  sourceImageUrl?: string;
  aspectRatio?: AspectRatio;
  /** If set, use exactly these adapter IDs instead of mode-based selection. */
  models?: string[];
}

export interface ModelResult {
  modelId: string;
  imageUrl: string; // ephemeral fal url — persist before storing
  latencyMs: number;
  costUsd: number;
}

export interface QcVerdict {
  score: number; // 0..1
  pass: boolean;
  reasons: string[];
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
}

// Progressive callbacks -> the UI paints as results arrive (perceived latency ~ one model).
export interface OrchestrateCallbacks {
  onCandidate?: (r: ModelResult) => void; // image landed
  onGraded?: (r: GradedResult) => void;   // QC scored (non-blocking)
}
