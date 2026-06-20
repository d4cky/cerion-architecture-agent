// Pure prompt-enhancement logic, kept free of any LLM/network imports so it's fully
// unit-testable. The route supplies the Gemini I/O; everything here is deterministic.

import type { InputType } from "@/lib/engine/types";
import { type KbEntry, DEFAULT_QUALITY_BOOSTERS } from "./knowledgeBase";

export interface EnhanceInput {
  instruction: string;
  inputKind: InputType;
  geometryLock: boolean;
  brief?: string[];
}

export const MAX_ENHANCED_LEN = 1500;

/** Build the single text prompt sent to Gemini to rewrite the user's instruction. */
export function buildEnhancePrompt(input: EnhanceInput, kb: KbEntry[]): string {
  const lines: string[] = [
    "You are a prompt engineer for an architectural image-rendering model.",
    "Rewrite the user's instruction into a single vivid, specific prompt that will produce a high-quality photorealistic architectural render.",
    "Rules:",
    "- Preserve the user's exact intent and subject. Do NOT invent a different scene.",
    input.geometryLock
      ? "- The building geometry, layout and proportions are LOCKED: do not add anything that changes structure, massing, or floor plan. Only enrich materials, lighting, mood, and camera."
      : "- You may enrich composition, materials, lighting, mood, and camera freely.",
    "- Be concrete about materials, lighting, time of day and camera where helpful.",
    "- Keep it under 120 words. Output ONLY the final prompt text — no preamble, no quotes, no markdown, no bullet points.",
  ];

  if (kb.length > 0) {
    lines.push(`Relevant vocabulary you may weave in: ${kb.map((k) => k.prompt).join("; ")}.`);
  }
  if (input.brief && input.brief.length > 0) {
    lines.push(`The user also selected these tags: ${input.brief.join(", ")}.`);
  }
  lines.push(`User instruction: "${input.instruction.trim()}"`);
  return lines.join("\n");
}

/**
 * Normalise raw Gemini output into a clean prompt: strip code fences, leading labels
 * ("Enhanced prompt:", "Here is..."), surrounding quotes, collapse whitespace, cap
 * length. Falls back to the original instruction if nothing usable remains.
 */
export function parseEnhancedPrompt(raw: string, original: string): string {
  let out = (raw ?? "").trim();

  // Strip Markdown code fences.
  out = out.replace(/^```[a-z]*\s*/i, "").replace(/\s*```$/i, "").trim();

  // Drop a leading label like "Enhanced prompt:", "Prompt:", "Here is the prompt:".
  out = out.replace(/^(?:enhanced\s+prompt|prompt|here(?:'s| is)[^:]*)\s*:\s*/i, "").trim();

  // Strip a single layer of surrounding quotes.
  out = out.replace(/^["'“”]+/, "").replace(/["'“”]+$/, "").trim();

  // Collapse all internal whitespace/newlines to single spaces.
  out = out.replace(/\s+/g, " ").trim();

  if (out.length === 0) return original.trim();
  return out.length > MAX_ENHANCED_LEN ? out.slice(0, MAX_ENHANCED_LEN).trim() : out;
}

/** Case-insensitive "does the base text already contain this phrase". */
function alreadyPresent(base: string, phrase: string): boolean {
  return base.toLowerCase().includes(phrase.toLowerCase());
}

/**
 * Deterministic, LLM-free enhancement used when Gemini is unavailable or rate-limited
 * (the free tier). Appends the matched KB phrases (or safe default quality boosters when
 * nothing matched) that aren't already in the instruction. Never changes the subject.
 */
export function fallbackEnhance(input: EnhanceInput, kb: KbEntry[]): string {
  const base = input.instruction.trim();
  const phrases = kb.length > 0 ? kb.map((k) => k.prompt) : DEFAULT_QUALITY_BOOSTERS;

  const additions: string[] = [];
  for (const p of phrases) {
    if (!alreadyPresent(base, p) && !additions.some((a) => a.toLowerCase() === p.toLowerCase())) {
      additions.push(p);
    }
  }
  if (additions.length === 0) return base;

  const sep = base.length === 0 ? "" : /[,.;]\s*$/.test(base) ? " " : ", ";
  const combined = `${base}${sep}${additions.join(", ")}`;
  return combined.length > MAX_ENHANCED_LEN ? combined.slice(0, MAX_ENHANCED_LEN).trim() : combined;
}
