import type { QcVerdict } from "./types";

function safeParseVerdict(raw: string): { score: number; reasons: string[] } {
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

export { safeParseVerdict };

const QC_THRESHOLD = 0.75;

export async function gradeOutput(imageUrl: string, instruction: string): Promise<QcVerdict> {
  const res = await fetch("/api/qc", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageUrl, instruction }),
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
    const detail = body.detail ? `: ${body.detail}` : "";
    throw new Error(body.error === "qc_unavailable" ? `qc_unavailable${detail}` : `qc_failed_${res.status}`);
  }

  const data = (await res.json()) as { score?: number; pass?: boolean; reasons?: string[] };
  const score = Math.max(0, Math.min(1, Number(data.score ?? 0)));
  return {
    score,
    pass: score >= QC_THRESHOLD,
    reasons: Array.isArray(data.reasons) ? data.reasons : [],
  };
}
