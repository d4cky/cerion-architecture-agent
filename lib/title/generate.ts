import { GoogleGenAI, createPartFromText } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  GEMINI_TEXT_MODEL,
  geminiClientOptions,
  resolveGeminiAuth,
} from "@/lib/gemini/auth";
import { logAiCall } from "@/lib/events";
import { tokensFromGeminiResponse } from "@/lib/pricing/aiCosts";

export function buildTitlePrompt(feedbackText: string): string {
  return (
    `You are naming architectural visualization renders. Given this render instruction, generate a concise 2–5 word evocative title. ` +
    `Instruction: "${feedbackText}". ` +
    `Reply with ONLY the title — no quotes, no period, no explanation.`
  );
}

/** Normalize model output into a short display title. */
export function parseGeneratedTitle(raw: string): string | null {
  const title = raw
    .trim()
    .replace(/^["']+/, "")
    .replace(/["'.]+$/g, "")
    .trim();
  return title.length > 0 ? title.slice(0, 80) : null;
}

export async function generateTitleFromInstruction(
  instruction: string,
  track?: { sb: SupabaseClient; userId?: string },
): Promise<string | null> {
  const auth = resolveGeminiAuth();
  const clientOptions = geminiClientOptions(auth);
  if (!clientOptions) return null;

  const ai = new GoogleGenAI(clientOptions);
  const response = await ai.models.generateContent({
    model: GEMINI_TEXT_MODEL,
    contents: [{ role: "user", parts: [createPartFromText(buildTitlePrompt(instruction))] }],
    // A title is 2–5 words; cap output tokens to avoid paying for a long generation.
    config: { temperature: 0.4, maxOutputTokens: 24 },
  });
  if (track) {
    const { inputTokens, outputTokens } = tokensFromGeminiResponse(response);
    await logAiCall(track.sb, { userId: track.userId, provider: "gemini", model: GEMINI_TEXT_MODEL, inputTokens, outputTokens });
  }
  const raw = response.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  return parseGeneratedTitle(raw);
}

/** Generate + persist a version title. Safe to call fire-and-forget after version insert. */
export async function generateAndPersistVersionTitle(
  supabase: SupabaseClient,
  versionId: string,
  instruction: string,
  userId?: string,
): Promise<string | null> {
  const title = await generateTitleFromInstruction(instruction, { sb: supabase, userId });
  if (!title) return null;

  const { error } = await supabase.from("render_versions").update({ title }).eq("id", versionId);
  if (error) {
    // Missing migration 0006 (title column) surfaces here on production Supabase.
    throw new Error(error.message);
  }
  return title;
}
