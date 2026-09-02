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
  /** False when generation or grading failed outright. */
  ok: boolean;
  score: number;
  pass: boolean;
  /** Billed even when the case failed. */
  costUsd: number;
  latencyMs: number;
  error?: string;
}

export interface WorkflowSummary {
  cases: number;
  meanScore: number;
  passRate: number;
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
  byWorkflow: Record<string, WorkflowSummary>;
}
