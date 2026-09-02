/**
 * The QC judging instrument: the prompts Gemini is scored against, and how its reply becomes
 * a verdict.
 *
 * Extracted from app/api/qc/route.ts so the eval harness grades with the *same* instrument
 * production uses. Duplicating these prompts would let the two drift, which would silently
 * invalidate every model comparison the harness produces — the scores would no longer be
 * measuring the same thing the app measures.
 *
 * Pure and dependency-free: no Supabase, no auth, no Gemini client. The route keeps
 * authentication, rate limiting, caching and spend logging; the eval script needs none of that.
 */
import { parseDimensions, computeQcScore, QC_PASS_THRESHOLD } from "@/lib/engine/qc";
import type { InputType, QcDimensions } from "@/lib/engine/types";

export interface QcResult {
  score: number;
  pass: boolean;
  reasons: string[];
  dimensions: QcDimensions;
}

// Prompt when we have both before+after images.
const EDIT_PROMPT =
  "You are a strict QC reviewer for architectural render edits. " +
  "The FIRST image is the source (before). The SECOND image is the output (after). " +
  "Score the output against the requested change on these 5 dimensions, each 0.00–1.00:\n" +
  "adherence: did the output implement the exact requested change?\n" +
  "consistency: is the building geometry, layout, and identity preserved vs the source?\n" +
  "realism: do materials, lighting, and perspective look physically plausible?\n" +
  "artifact_free: no warping, duplicate objects, garbled/floating text, or glitches?\n" +
  "format: frame fills cleanly, no bad crop or unexpected aspect ratio change?\n" +
  'Respond ONLY with this JSON — no markdown, no other text:\n' +
  '{"adherence":0.90,"consistency":0.85,"realism":0.80,"artifact_free":0.95,"format":1.00,"reasons":["short reason 1","short reason 2"]}';

// Prompt for text-to-image (no source to compare against → consistency N/A = 1.0).
const TEXT_PROMPT =
  "You are a strict QC reviewer for AI-generated architectural images. " +
  "Score the image on these 5 dimensions, each 0.00–1.00:\n" +
  "adherence: does the image match the requested description?\n" +
  "consistency: set to 1.00 (not applicable — no source image to compare against).\n" +
  "realism: do materials, lighting, and perspective look physically plausible?\n" +
  "artifact_free: no warping, duplicate objects, garbled/floating text, or glitches?\n" +
  "format: frame fills cleanly, good composition?\n" +
  'Respond ONLY with this JSON — no markdown, no other text:\n' +
  '{"adherence":0.90,"consistency":1.00,"realism":0.80,"artifact_free":0.95,"format":1.00,"reasons":["short reason 1"]}';

const CONSISTENCY_LINE = "is the building geometry, layout, and identity preserved vs the source?";

/**
 * The scoring prompt for a workflow. Each geometry workflow rewrites the consistency question
 * to match what "unchanged" means for it: a sketch is a composition to respect, a massing model
 * is volumes and a camera to preserve, a render is a building whose identity must survive.
 */
export function qcPromptFor(inputType: InputType, hasSource: boolean): string {
  if (inputType === "lineart_render")
    return EDIT_PROMPT.replace(
      CONSISTENCY_LINE,
      "does the render respect the sketch composition while allowing photoreal interpretation?",
    );
  if (inputType === "massing_render")
    return EDIT_PROMPT.replace(
      CONSISTENCY_LINE,
      "are the massing volumes, proportions, and camera preserved vs the source model, now rendered photorealistically?",
    );
  return hasSource ? EDIT_PROMPT : TEXT_PROMPT;
}

/**
 * Turn the model's reply into a verdict. Fails closed: unparseable output scores 0 rather than
 * defaulting to something that might pass.
 */
export function parseAndScore(text: string, inputType: InputType): QcResult {
  const dimensions = parseDimensions(text);
  const score = computeQcScore(dimensions, inputType);
  const reasons: string[] = [];
  try {
    const cleaned = text.replace(/```json|```/g, "").trim();
    const raw = JSON.parse(cleaned) as { reasons?: unknown };
    if (Array.isArray(raw.reasons)) reasons.push(...(raw.reasons as string[]));
  } catch {
    /* reasons are optional — the score already fell through parseDimensions */
  }
  return { score, pass: score >= QC_PASS_THRESHOLD, reasons, dimensions };
}
