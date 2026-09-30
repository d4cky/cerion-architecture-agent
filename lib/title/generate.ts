import type { SupabaseClient } from "@supabase/supabase-js";
import { aiAvailable, generate } from "@/lib/ai/generate";
import { logAiCall } from "@/lib/events";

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
  if (!aiAvailable()) return null;
  // A title is 2–5 words; cap output tokens to avoid paying for a long generation.
  const response = await generate({ text: buildTitlePrompt(instruction), temperature: 0.4, maxTokens: 24 });
  if (track) {
    await logAiCall(track.sb, { userId: track.userId, provider: response.provider, model: response.model, inputTokens: response.inputTokens, outputTokens: response.outputTokens });
  }
  const raw = response.text;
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
