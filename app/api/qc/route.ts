import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { qcPromptFor, parseAndScore, type QcResult } from "@/lib/qc/grader";
import { inputKindSchema, MAX_PROMPT_LEN, detectInjection, sanitizePromptText } from "@/lib/validation";
import { logEvent, logAiCall } from "@/lib/events";
import { aiAvailable, generate } from "@/lib/ai/generate";
import { consumeRateLimit } from "@/lib/ratelimit";
import { logServerError } from "@/lib/ops/logServerError";

const bodySchema = z
  .object({
    // Output image: either a URL the server fetches, or pre-downscaled base64 from the
    // client (preferred — far fewer vision tokens and no server image fetch).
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

// Per-instance cache: hash(sourceUrl|outputUrl|instruction) → scored result.
// Prevents re-scoring the same generation within one warm serverless instance.
const qcCache = new Map<string, QcResult>();
function cacheKey(sourceUrl: string | undefined, outputUrl: string, instruction: string) {
  return createHash("sha256").update(`${sourceUrl ?? ""}|${outputUrl}|${instruction}`).digest("hex");
}

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Per-user rate limit — QC is a billable vision call; cap direct abuse. Generous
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

  if (!aiAvailable("vision")) return NextResponse.json({ error: "qc_unavailable" }, { status: 503 });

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
  const systemPrompt = qcPromptFor(inputType, hasSource);

  try {
    const response = await generate(
      {
        text: `${systemPrompt}\n\nRequested change: "${instruction}"`,
        images: [...(hasSource ? [{ b64: srcBytes!, mime: srcMime }] : []), { b64: imgBytes, mime: mimeType }],
        // temperature 0 for reproducible scores; cap output — QC returns one short JSON line.
        temperature: 0,
        maxTokens: 256,
      },
      "vision",
    );
    const result = parseAndScore(response.text || "{}", inputType);
    qcCache.set(key, result);
    await logAiCall(supabase, { userId: user.id, provider: response.provider, model: response.model, inputTokens: response.inputTokens, outputTokens: response.outputTokens });
    return NextResponse.json(result);
  } catch (error) {
    // Upstream text stays in our logs; the browser only learns that scoring is unavailable.
    logServerError({ route: "/api/qc", code: 503, error });
    console.error("[qc] scoring failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "qc_unavailable" }, { status: 503 });
  }
}
