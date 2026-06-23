import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, createPartFromText } from "@google/genai";
import { createClient } from "@/lib/supabase/server";
import { consumeRateLimit } from "@/lib/ratelimit";
import { compilePromptSchema, detectInjection, sanitizePromptText } from "@/lib/validation";
import { GEMINI_TEXT_MODEL, geminiClientOptions, resolveGeminiAuth } from "@/lib/gemini/auth";
import { logEvent, logAiCall } from "@/lib/events";
import { tokensFromGeminiResponse } from "@/lib/pricing/aiCosts";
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

  const clientOptions = geminiClientOptions(resolveGeminiAuth());
  if (!clientOptions) {
    return NextResponse.json({
      prompt: fallbackCompile(input, kb),
      source: "fallback",
      reason: "gemini_unavailable",
    });
  }

  try {
    const ai = new GoogleGenAI(clientOptions);
    const response = await ai.models.generateContent({
      model: GEMINI_TEXT_MODEL,
      contents: [{ role: "user", parts: [createPartFromText(buildCompilerPrompt(input, kb))] }],
      config: {
        systemInstruction: COMPILER_SYSTEM_INSTRUCTION,
        temperature: 0.4, // deterministic compiler, not a creative writer
        maxOutputTokens: 1200,
        responseMimeType: "application/json",
        // COMPILER_RESPONSE_SCHEMA uses the SDK's uppercase Schema type names.
        responseSchema: COMPILER_RESPONSE_SCHEMA as never,
      },
    });
    const raw = response.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const { inputTokens, outputTokens } = tokensFromGeminiResponse(response);
    await logAiCall(supabase, { userId: user.id, provider: "gemini", model: GEMINI_TEXT_MODEL, inputTokens, outputTokens });
    const compiled = parseCompilerOutput(raw);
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
    console.error("[prompt/compile] gemini failed, using fallback:", e instanceof Error ? e.message : e);
    return NextResponse.json({
      prompt: fallbackCompile(input, kb),
      source: "fallback",
      reason: "gemini_error",
    });
  }
}
