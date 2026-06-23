import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { GoogleGenAI, createPartFromBase64, createPartFromText } from "@google/genai";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseDimensions, computeQcScore } from "@/lib/engine/qc";
import type { QcDimensions } from "@/lib/engine/types";
import { inputKindSchema, MAX_PROMPT_LEN, detectInjection, sanitizePromptText } from "@/lib/validation";
import { logEvent, logAiCall } from "@/lib/events";
import { tokensFromGeminiResponse } from "@/lib/pricing/aiCosts";
import { consumeRateLimit } from "@/lib/ratelimit";

const QC_MODEL = "gemini-3.1-flash-lite";

const bodySchema = z
  .object({
    // Output image: either a URL the server fetches, or pre-downscaled base64 from the
    // client (preferred — far fewer Gemini vision tokens and no server image fetch).
    imageUrl: z.string().url().optional(),
    imageB64: z.string().min(1).optional(),
    imageMime: z.enum(["image/png", "image/jpeg"]).optional(),
    sourceImageUrl: z.string().url().optional(), // source for consistency scoring; absent on text-to-image
    sourceB64: z.string().min(1).optional(),
    sourceMime: z.enum(["image/png", "image/jpeg"]).optional(),
    instruction: z.string().min(1).max(MAX_PROMPT_LEN),
    inputType: inputKindSchema.default("photoreal_edit"),
  })
  .refine((d) => !!(d.imageUrl || d.imageB64), { message: "image required" });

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

function cleanEnvValue(value?: string) {
  if (!value) return undefined;
  return value.replace(/\s+#.*$/, "").replace(/\\+$/, "").trim();
}

function isServiceDisabledError(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  return /SERVICE_DISABLED|Agent Platform API has not been used|aiplatform\.googleapis\.com/i.test(text);
}

// Per-instance cache: hash(sourceUrl|outputUrl|instruction) → scored result.
// Prevents re-scoring the same generation within one warm serverless instance.
type CachedResult = { score: number; pass: boolean; reasons: string[]; dimensions: QcDimensions };
const qcCache = new Map<string, CachedResult>();
function cacheKey(sourceUrl: string | undefined, outputUrl: string, instruction: string) {
  return createHash("sha256").update(`${sourceUrl ?? ""}|${outputUrl}|${instruction}`).digest("hex");
}

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Per-user rate limit — QC is a billable Gemini vision call; cap direct abuse. Generous
  // enough for a board "Generate All" fan-out (several candidates scored back-to-back).
  if (!(await consumeRateLimit(`${user.id}:qc`, 60)))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const { imageUrl, imageB64, imageMime, sourceImageUrl, sourceB64, sourceMime, inputType } = parsed.data;

  // Prompt hardening: flag obvious injection attempts, then forward the cleaned text.
  const rawInstruction = parsed.data.instruction;
  const flags = detectInjection(rawInstruction);
  if (flags.length)
    await logEvent(supabase, {
      userId: user.id,
      type: "suspicious_input",
      payload: { route: "qc", patterns: flags, sample: rawInstruction.slice(0, 200) },
    });
  const instruction = sanitizePromptText(rawInstruction);

  // Identify the image for caching whether it arrived as a URL or inline base64.
  const outId = imageUrl ?? createHash("sha256").update(imageB64 ?? "").digest("hex");
  const srcId = sourceImageUrl ?? (sourceB64 ? createHash("sha256").update(sourceB64).digest("hex") : undefined);
  const key = cacheKey(srcId, outId, instruction);
  const hit = qcCache.get(key);
  if (hit) return NextResponse.json(hit);

  const devApiKey = cleanEnvValue(process.env.GOOGLE_API_KEY);
  const geminiApiKey = cleanEnvValue(process.env.GEMINI_API_KEY);
  const apiKey = devApiKey ?? geminiApiKey; // AQ. is the newer AI Studio format — treat as regular key
  const accessToken = cleanEnvValue(
    process.env.GEMINI_ACCESS_TOKEN ?? process.env.GOOGLE_GENAI_ACCESS_TOKEN,
  );
  const enterpriseFlag = cleanEnvValue(
    process.env.GEMINI_USE_ENTERPRISE ?? process.env.GOOGLE_GENAI_USE_ENTERPRISE,
  )?.toLowerCase();
  // Enterprise (Vertex AI) only when explicitly configured — never infer from key prefix
  const useEnterprise = enterpriseFlag
    ? ["1", "true", "yes"].includes(enterpriseFlag)
    : Boolean(accessToken);
  const project = process.env.GOOGLE_CLOUD_PROJECT;
  const location = process.env.GOOGLE_CLOUD_LOCATION;
  if (useEnterprise && accessToken && !(project && location))
    return NextResponse.json({ error: "qc_unavailable" }, { status: 503 });
  if (!apiKey && !accessToken && !(useEnterprise && project && location))
    return NextResponse.json({ error: "qc_unavailable" }, { status: 503 });

  // Output image (always required): use client-provided base64 if present (already
  // downscaled), otherwise fetch the URL server-side.
  let imgBytes: string;
  let mimeType: "image/png" | "image/jpeg";
  if (imageB64) {
    imgBytes = imageB64;
    mimeType = imageMime ?? "image/jpeg";
  } else {
    const imgRes = await fetch(imageUrl!);
    if (!imgRes.ok) return NextResponse.json({ error: "image_fetch_failed" }, { status: 502 });
    imgBytes = Buffer.from(await imgRes.arrayBuffer()).toString("base64");
    mimeType = (imgRes.headers.get("content-type") ?? "image/png") as "image/png" | "image/jpeg";
  }

  // Source image if provided (same base64-or-fetch resolution).
  let srcBytes: string | undefined;
  let srcMime: "image/png" | "image/jpeg" = "image/png";
  if (sourceB64) {
    srcBytes = sourceB64;
    srcMime = sourceMime ?? "image/jpeg";
  } else if (sourceImageUrl) {
    const srcRes = await fetch(sourceImageUrl);
    if (srcRes.ok) {
      srcBytes = Buffer.from(await srcRes.arrayBuffer()).toString("base64");
      srcMime = (srcRes.headers.get("content-type") ?? "image/png") as "image/png" | "image/jpeg";
    }
  }

  const hasSource = Boolean(srcBytes);
  const systemPrompt = inputType === "lineart_render"
    ? EDIT_PROMPT.replace(
        "is the building geometry, layout, and identity preserved vs the source?",
        "does the render respect the sketch composition while allowing photoreal interpretation?",
      )
    : inputType === "massing_render"
      ? EDIT_PROMPT.replace(
          "is the building geometry, layout, and identity preserved vs the source?",
          "are the massing volumes, proportions, and camera preserved vs the source model, now rendered photorealistically?",
        )
      : hasSource ? EDIT_PROMPT : TEXT_PROMPT;

  const parts = [
    createPartFromText(`${systemPrompt}\n\nRequested change: "${instruction}"`),
    ...(hasSource ? [createPartFromBase64(srcBytes!, srcMime)] : []),
    createPartFromBase64(imgBytes, mimeType),
  ];

  const requestContents = [{ role: "user", parts }];

  async function generateWithClient(options: ConstructorParameters<typeof GoogleGenAI>[0]) {
    const ai = new GoogleGenAI(options);
    return ai.models.generateContent({
      model: QC_MODEL,
      contents: requestContents as never,
      // temperature 0 for reproducible scores; cap output — QC returns one short JSON line.
      config: { temperature: 0, maxOutputTokens: 256 },
    });
  }

  function parseAndScore(text: string): CachedResult {
    const dimensions = parseDimensions(text);
    const score = computeQcScore(dimensions, inputType);
    const reasons: string[] = [];
    try {
      const cleaned = text.replace(/```json|```/g, "").trim();
      const raw = JSON.parse(cleaned) as { reasons?: unknown };
      if (Array.isArray(raw.reasons)) reasons.push(...(raw.reasons as string[]));
    } catch { /* ignore */ }
    return { score, pass: score >= 0.75, reasons, dimensions };
  }

  try {
    const response = await generateWithClient(
      useEnterprise
        ? accessToken
          ? {
              enterprise: true,
              project,
              location,
              googleAuthOptions: { credentials: { access_token: accessToken } } as never,
            }
          : { enterprise: true, project, location }
        : { apiKey: apiKey! },
    );

    const raw = response.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
    const result = parseAndScore(raw);
    qcCache.set(key, result);
    const { inputTokens, outputTokens } = tokensFromGeminiResponse(response);
    await logAiCall(supabase, { userId: user.id, provider: "gemini", model: QC_MODEL, inputTokens, outputTokens });
    return NextResponse.json(result);
  } catch (error) {
    if (useEnterprise && apiKey && isServiceDisabledError(error)) {
      const fallback = await generateWithClient({ apiKey });
      const raw = fallback.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
      const result = parseAndScore(raw);
      qcCache.set(key, result);
      const { inputTokens, outputTokens } = tokensFromGeminiResponse(fallback);
      await logAiCall(supabase, { userId: user.id, provider: "gemini", model: QC_MODEL, inputTokens, outputTokens });
      return NextResponse.json(result);
    }

    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "qc_unavailable", detail: message }, { status: 503 });
  }
}
