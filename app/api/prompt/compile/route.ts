import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { consumeRateLimit } from "@/lib/ratelimit";
import { compilePromptSchema, detectInjection, sanitizePromptText } from "@/lib/validation";
import { aiAvailable, generate } from "@/lib/ai/generate";
import { logEvent, logAiCall } from "@/lib/events";
import { retrieveKnowledge } from "@/lib/prompt/knowledgeBase";
import {
  buildCompilerPrompt,
  parseCompilerOutput,
  fallbackCompile,
  COMPILER_SYSTEM_INSTRUCTION,
  COMPILER_RESPONSE_SCHEMA,
  type CompilerInput,
} from "@/lib/prompt/compiler";

export const runtime = "nodejs";

/**
 * Compiles an informal render request into a deterministic, structured architectural spec
 * (structure / materials / lighting / foliage / camera + one dense optimised prompt). Same
 * resilience contract as /api/prompt/enhance: if Gemini is unavailable or errors (free
 * AI-Studio tier), returns a deterministic KB-based structured fallback so it never hard-fails.
 */
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  if (!(await consumeRateLimit(`${user.id}:compile`, 20)))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const parsed = compilePromptSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const { inputKind, geometryLock, brief, projectContext } = parsed.data;
  const flags = detectInjection(parsed.data.rawInput);
  if (flags.length)
    await logEvent(supabase, {
      userId: user.id,
      type: "suspicious_input",
      payload: { route: "compile", patterns: flags, sample: parsed.data.rawInput.slice(0, 200) },
    });
  const rawInput = sanitizePromptText(parsed.data.rawInput);

  const kb = retrieveKnowledge(rawInput, { inputKind });
  const input: CompilerInput = { rawInput, inputKind, geometryLock, brief, projectContext };

  if (!aiAvailable()) {
    return NextResponse.json({
      prompt: fallbackCompile(input, kb),
      source: "fallback",
      reason: "ai_unavailable",
    });
  }

  try {
    const response = await generate({
      system: COMPILER_SYSTEM_INSTRUCTION,
      text: buildCompilerPrompt(input, kb),
      temperature: 0.4, // deterministic compiler, not a creative writer
      maxTokens: 1200,
      // COMPILER_RESPONSE_SCHEMA uses the Gemini SDK's uppercase Schema type names.
      json: { geminiSchema: COMPILER_RESPONSE_SCHEMA },
    });
    await logAiCall(supabase, { userId: user.id, provider: response.provider, model: response.model, inputTokens: response.inputTokens, outputTokens: response.outputTokens });
    const compiled = parseCompilerOutput(response.text);
    if (!compiled) {
      // Valid response shape but unparseable/failed Zod → deterministic fallback.
      return NextResponse.json({
        prompt: fallbackCompile(input, kb),
        source: "fallback",
        reason: "parse_failed",
      });
    }
    return NextResponse.json({ prompt: compiled, source: "llm" });
  } catch (e) {
    console.error("[prompt/compile] AI failed, using fallback:", e instanceof Error ? e.message : e);
    return NextResponse.json({
      prompt: fallbackCompile(input, kb),
      source: "fallback",
      reason: "ai_error",
    });
  }
}
