import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { GoogleGenAI, createPartFromBase64, createPartFromText } from "@google/genai";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseDimensions, computeQcScore } from "@/lib/engine/qc";
import type { QcDimensions } from "@/lib/engine/types";
import { inputKindSchema } from "@/lib/validation";

const bodySchema = z.object({
  imageUrl: z.string().url(),
  sourceImageUrl: z.string().url().optional(), // source for consistency scoring; absent on text-to-image
  instruction: z.string().min(1),
  inputType: inputKindSchema.default("photoreal_edit"),
});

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

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.format() }, { status: 400 });
  const { imageUrl, sourceImageUrl, instruction, inputType } = parsed.data;

  const key = cacheKey(sourceImageUrl, imageUrl, instruction);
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

  // Fetch output image (always required).
  const imgRes = await fetch(imageUrl);
  if (!imgRes.ok) return NextResponse.json({ error: "image_fetch_failed" }, { status: 502 });
  const imgBytes = Buffer.from(await imgRes.arrayBuffer()).toString("base64");
  const mimeType = (imgRes.headers.get("content-type") ?? "image/png") as "image/png" | "image/jpeg";

  // Fetch source image if provided.
  let srcBytes: string | undefined;
  let srcMime: "image/png" | "image/jpeg" = "image/png";
  if (sourceImageUrl) {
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
      model: "gemini-3.1-flash-lite",
      contents: requestContents as never,
      config: { temperature: 0 }, // temperature 0 for reproducible scores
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
    return NextResponse.json(result);
  } catch (error) {
    if (useEnterprise && apiKey && isServiceDisabledError(error)) {
      const fallback = await generateWithClient({ apiKey });
      const raw = fallback.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
      const result = parseAndScore(raw);
      qcCache.set(key, result);
      return NextResponse.json(result);
    }

    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "qc_unavailable", detail: message }, { status: 503 });
  }
}
