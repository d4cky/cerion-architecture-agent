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
    // QC unavailable (e.g. GEMINI_API_KEY not set) -> pass with score 0 so the loop
    // still returns a winner rather than failing silently.
    return { score: 0, pass: false, reasons: ["qc_unavailable"] };
  }

  const data = (await res.json()) as { score?: number; pass?: boolean; reasons?: string[] };
  const score = Math.max(0, Math.min(1, Number(data.score ?? 0)));
  return {
    score,
    pass: score >= QC_THRESHOLD,
    reasons: Array.isArray(data.reasons) ? data.reasons : [],
  };
}
