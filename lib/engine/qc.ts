import type { InputType, QcDimensions, QcVerdict } from "./types";

// Weights must sum to 1.0.
const WEIGHTS = {
  adherence:     0.40,
  consistency:   0.25,
  realism:       0.20,
  artifact_free: 0.10,
  format:        0.05,
} as const;

export type QcWeights = Record<keyof typeof WEIGHTS, number>;

export const MODE_WEIGHTS: Record<InputType, QcWeights> = {
  photoreal_edit: WEIGHTS,
  lineart_render: {
    adherence:     0.40,
    consistency:   0.10,
    realism:       0.35,
    artifact_free: 0.10,
    format:        0.05,
  },
  massing_render: {
    // Massing → render: the volumes/camera MUST be preserved (high consistency), while we still
    // reward believable materials and lighting.
    adherence:     0.30,
    consistency:   0.30,
    realism:       0.30,
    artifact_free: 0.05,
    format:        0.05,
  },
  text_to_image: {
    adherence:     0.45,
    consistency:   0.00,
    realism:       0.35,
    artifact_free: 0.15,
    format:        0.05,
  },
};

// Veto: if either gate fires, cap QC at 0.5 (fail), regardless of weighted sum.
const VETO_CONSISTENCY = 0.4; // wrong building → not useful even if pretty
const VETO_ADHERENCE   = 0.3; // didn't attempt the change → not useful

/** Weighted score at or above which a render is considered good enough to keep. */
export const QC_PASS_THRESHOLD = 0.75;
const PASS_THRESHOLD = QC_PASS_THRESHOLD;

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

export function computeQcScore(d: QcDimensions, inputType: InputType = "photoreal_edit"): number {
  const weights = MODE_WEIGHTS[inputType];
  const weighted =
    d.adherence     * weights.adherence +
    d.consistency   * weights.consistency +
    d.realism       * weights.realism +
    d.artifact_free * weights.artifact_free +
    d.format        * weights.format;
  const consistencyVetoApplies = inputType === "photoreal_edit" && d.consistency < VETO_CONSISTENCY;
  if (consistencyVetoApplies || d.adherence < VETO_ADHERENCE) {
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

// Longest-edge cap for QC images. Gemini vision cost scales with image dimensions, and
// QC scoring doesn't need full resolution — downscaling here cuts vision tokens sharply.
const QC_MAX_DIM = 768;

/**
 * Client-side downscale to a small JPEG base64 (no data: prefix). Returns null when the
 * DOM/canvas isn't available or anything fails, so the caller falls back to sending the
 * URL for the server to fetch at full size.
 */
async function downscaleToBase64(url: string, maxDim = QC_MAX_DIM): Promise<string | null> {
  if (typeof document === "undefined" || typeof createImageBitmap === "undefined") return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const bmp = await createImageBitmap(await res.blob());
    const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0, w, h);
    const b64 = canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
    return b64 || null;
  } catch {
    return null;
  }
}

export async function gradeOutput(
  outputUrl: string,
  instruction: string,
  sourceImageUrl?: string,
  inputType: InputType = "photoreal_edit",
): Promise<QcVerdict> {
  // Downscale both images client-side in parallel; fall back to URLs on any failure.
  const [outB64, srcB64] = await Promise.all([
    downscaleToBase64(outputUrl),
    sourceImageUrl ? downscaleToBase64(sourceImageUrl) : Promise.resolve(null),
  ]);

  const body: Record<string, unknown> = { instruction, inputType };
  if (outB64) {
    body.imageB64 = outB64;
    body.imageMime = "image/jpeg";
  } else {
    body.imageUrl = outputUrl;
  }
  if (sourceImageUrl) {
    if (srcB64) {
      body.sourceB64 = srcB64;
      body.sourceMime = "image/jpeg";
    } else {
      body.sourceImageUrl = sourceImageUrl;
    }
  }

  const res = await fetch("/api/qc", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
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
