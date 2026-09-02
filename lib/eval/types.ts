/** Shared shapes for the model eval harness. */
import type { InputType } from "@/lib/engine/types";

/** One fixed architectural case every candidate model is run against. */
export interface GoldenCase {
  /** Stable slug — the scorecard keys on it, so renaming a case breaks comparability. */
  id: string;
  workflow: InputType;
  instruction: string;
  /** Required for every workflow that edits an existing image. */
  sourceImageUrl?: string;
  /** Surgical-fill cases only. */
  maskImageUrl?: string;
  /** What a human should check survived. Reference for review — not scored. */
  mustPreserve?: string[];
}

export interface CaseResult {
  caseId: string;
  workflow: InputType;
  /** False only when every repeat failed. */
  ok: boolean;
  /** Mean score across the repeats that produced one. */
  score: number;
  pass: boolean;
  /** Billed even when the case failed. */
  costUsd: number;
  latencyMs: number;
  /** Repeats attempted, and how many produced a score. */
  runs: number;
  okRuns: number;
  /** Spread across repeats. Undefined below two scored runs — nothing to spread. */
  scoreSd?: number;
  error?: string;
}

export interface WorkflowSummary {
  cases: number;
  meanScore: number;
  passRate: number;
  /** Spread of case scores within this workflow. */
  scoreSd: number;
  /**
   * Uncertainty of `meanScore`. Infinity below two cases: one case has no measurable spread,
   * which is not the same as being perfectly precise.
   */
  standardError: number;
}

export interface Scorecard {
  modelId: string;
  label: string;
  runAt: string;
  cases: number;
  ok: number;
  failed: number;
  meanScore: number;
  passRate: number;
  totalCostUsd: number;
  meanLatencyMs: number;
  /** Repeats per case in this run. */
  repeats: number;
  byWorkflow: Record<string, WorkflowSummary>;
}
