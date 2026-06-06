import type { QcDimensions, QcVerdict } from "./types";

// Weights must sum to 1.0.
const WEIGHTS = {
  adherence:     0.40,
  consistency:   0.25,
  realism:       0.20,
  artifact_free: 0.10,
  format:        0.05,
} as const;

// Veto: if either gate fires, cap QC at 0.5 (fail), regardless of weighted sum.
const VETO_CONSISTENCY = 0.4; // wrong building → not useful even if pretty
const VETO_ADHERENCE   = 0.3; // didn't attempt the change → not useful

const PASS_THRESHOLD = 0.75;

export function parseDimensions(raw: string): QcDimensions {
  try {
    const cleaned = raw.replace(/```json|```/g, "").trim();
    const p = JSON.parse(cleaned) as Record<string, unknown>;
    const clamp = (v: unknown) => Math.max(0, Math.min(1, Number(v ?? 0)));
    return {
      adherence:     clamp(p.adherence),
      consistency:   clamp(p.consistency ?? 1), // 1.0 = N/A (no source to compare)
      realism:       clamp(p.realism),
      artifact_free: clamp(p.artifact_free),
      format:        clamp(p.format),
    };
  } catch {
    return { adherence: 0, consistency: 1, realism: 0, artifact_free: 0, format: 0 };
  }
}

export function computeQcScore(d: QcDimensions): number {
  const weighted =
    d.adherence     * WEIGHTS.adherence +
    d.consistency   * WEIGHTS.consistency +
    d.realism       * WEIGHTS.realism +
    d.artifact_free * WEIGHTS.artifact_free +
    d.format        * WEIGHTS.format;
  if (d.consistency < VETO_CONSISTENCY || d.adherence < VETO_ADHERENCE) {
    return Math.min(weighted, 0.5);
  }
  return weighted;
}

// Legacy: kept for fallback + backward-compat tests.
export function safeParseVerdict(raw: string): { score: number; reasons: string[] } {
  try {
    const cleaned = raw.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(cleaned) as { score?: unknown; reasons?: unknown };
    const score = Math.max(0, Math.min(1, Number(parsed.score ?? 0)));
    const reasons = Array.isArray(parsed.reasons) ? (parsed.reasons as string[]) : [];
    return { score: Number.isNaN(score) ? 0 : score, reasons };
  } catch {
    return { score: 0, reasons: [] };
  }
}

export async function gradeOutput(
  outputUrl: string,
  instruction: string,
  sourceImageUrl?: string,
): Promise<QcVerdict> {
  const res = await fetch("/api/qc", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageUrl: outputUrl, sourceImageUrl, instruction }),
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
    const detail = body.detail ? `: ${body.detail}` : "";
    throw new Error(body.error === "qc_unavailable" ? `qc_unavailable${detail}` : `qc_failed_${res.status}`);
  }

  const data = (await res.json()) as {
    score?: number;
    pass?: boolean;
    reasons?: string[];
    dimensions?: QcDimensions;
  };
  const score = Math.max(0, Math.min(1, Number(data.score ?? 0)));
  return {
    score,
    pass: score >= PASS_THRESHOLD,
    reasons: Array.isArray(data.reasons) ? data.reasons : [],
    dimensions: data.dimensions,
  };
}
