import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { consumeRateLimit } from "@/lib/ratelimit";
import { enhancePromptSchema, detectInjection, sanitizePromptText } from "@/lib/validation";
import { aiAvailable, generate } from "@/lib/ai/generate";
import { logEvent, logAiCall } from "@/lib/events";
import { retrieveKnowledge } from "@/lib/prompt/knowledgeBase";
import { buildEnhancePrompt, parseEnhancedPrompt, fallbackEnhance, type EnhanceInput } from "@/lib/prompt/enhance";

export const runtime = "nodejs";

/**
 * Rewrites a terse render instruction into a richer, model-ready prompt using Gemini +
 * a curated architectural knowledge base. Resilient by design: if Gemini is unavailable
 * or rate-limited (free AI-Studio tier), it returns a deterministic KB-based fallback so
 * the feature never hard-fails.
 */
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  if (!(await consumeRateLimit(`${user.id}:enhance`, 20)))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const parsed = enhancePromptSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const { inputKind, geometryLock, brief } = parsed.data;
  const flags = detectInjection(parsed.data.instruction);
  if (flags.length)
    await logEvent(supabase, {
      userId: user.id,
      type: "suspicious_input",
      payload: { route: "enhance", patterns: flags, sample: parsed.data.instruction.slice(0, 200) },
    });
  const instruction = sanitizePromptText(parsed.data.instruction);

  const kb = retrieveKnowledge(instruction, { inputKind });
  const input: EnhanceInput = { instruction, inputKind, geometryLock, brief };
  const knowledge = kb.map((k) => k.term);

  if (!aiAvailable()) {
    return NextResponse.json({
      enhanced: fallbackEnhance(input, kb),
      source: "fallback",
      reason: "ai_unavailable",
      knowledge,
    });
  }

  try {
    // Enhanced prompt is capped at ~120 words; bound output tokens accordingly.
    const response = await generate({ text: buildEnhancePrompt(input, kb), temperature: 0.7, maxTokens: 400 });
    const enhanced = parseEnhancedPrompt(response.text, instruction);
    await logAiCall(supabase, { userId: user.id, provider: response.provider, model: response.model, inputTokens: response.inputTokens, outputTokens: response.outputTokens });
    return NextResponse.json({ enhanced, source: "llm", knowledge });
  } catch (e) {
    // Rate limits / transient AI errors on every host → graceful offline enhancement.
    console.error("[prompt/enhance] AI failed, using fallback:", e instanceof Error ? e.message : e);
    return NextResponse.json({
      enhanced: fallbackEnhance(input, kb),
      source: "fallback",
      reason: "ai_error",
      knowledge,
    });
  }
}
