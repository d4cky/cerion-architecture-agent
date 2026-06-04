import { fal } from "@/lib/falClient";
import type { QcVerdict } from "./types";

const QC_MODEL = "fal-ai/any-vision-llm"; // VERIFY: swap for a cheap vision model you trust
const QC_THRESHOLD = 0.75; // tune against your real renders

function qcPrompt(instruction: string): string {
  return [
    "You are a strict QC reviewer for architectural render edits.",
    `Compare the image to this requested change: "${instruction}".`,
    "Score 0..1 for how well the image satisfies the request.",
    "Penalize: ignored instructions, garbled/misspelled text, warped geometry,",
    "unrealistic lighting or materials, and visible artifacts.",
    'Respond ONLY with JSON: {"score": number, "reasons": string[]}',
  ].join("\n");
}

export async function gradeOutput(imageUrl: string, instruction: string): Promise<QcVerdict> {
  const res = (await fal.subscribe(QC_MODEL, {
    input: { image_url: imageUrl, prompt: qcPrompt(instruction) },
  })) as { data?: { output?: string }; output?: string };
  const raw = res?.data?.output ?? res?.output ?? "{}";
  const parsed = safeJson(raw);
  const score = clamp01(Number(parsed.score ?? 0));
  return { score, pass: score >= QC_THRESHOLD, reasons: Array.isArray(parsed.reasons) ? parsed.reasons : [] };
}

function safeJson(s: string): { score?: number; reasons?: string[] } {
  try {
    return JSON.parse(String(s).replace(/```json|```/g, "").trim());
  } catch {
    return {};
  }
}
function clamp01(n: number): number {
  return Math.max(0, Math.min(1, Number.isNaN(n) ? 0 : n));
}
