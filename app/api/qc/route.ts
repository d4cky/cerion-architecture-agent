import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const bodySchema = z.object({
  imageUrl: z.string().url(),
  instruction: z.string().min(1),
});

const SYSTEM_PROMPT =
  'You are a strict QC reviewer for architectural render edits. Compare the image to the requested change. ' +
  'Score 0..1 for how well it satisfies the request. Penalize ignored instructions, garbled text, ' +
  'warped geometry, unrealistic lighting/materials, artifacts. ' +
  'Respond ONLY with JSON {"score": number, "reasons": string[]}.';

function safeParseVerdict(raw: string): { score: number; reasons: string[] } {
  try {
    const cleaned = raw.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(cleaned) as { score?: unknown; reasons?: unknown };
    const score = Math.max(0, Math.min(1, Number(parsed.score ?? 0)));
    const reasons = Array.isArray(parsed.reasons) ? (parsed.reasons as string[]) : [];
    return { score: Number.isNaN(score) ? 0 : score, reasons };
  } catch {
    return { score: 0, reasons: [] };
  }
}

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.format() }, { status: 400 });
  const { imageUrl, instruction } = parsed.data;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "qc_unavailable" }, { status: 503 });

  // Fetch image bytes and pass inline — signed Supabase URLs aren't accessible to Google.
  const imgRes = await fetch(imageUrl);
  if (!imgRes.ok) return NextResponse.json({ error: "image_fetch_failed" }, { status: 502 });
  const imgBytes = Buffer.from(await imgRes.arrayBuffer()).toString("base64");
  const mimeType = (imgRes.headers.get("content-type") ?? "image/png") as "image/png" | "image/jpeg";

  const genai = new GoogleGenerativeAI(apiKey);
  const model = genai.getGenerativeModel({ model: "gemini-1.5-flash" });

  const result = await model.generateContent([
    { text: SYSTEM_PROMPT },
    { text: `Requested change: "${instruction}"` },
    { inlineData: { mimeType, data: imgBytes } },
  ]);

  const raw = result.response.text();
  const { score, reasons } = safeParseVerdict(raw);
  return NextResponse.json({ score, pass: score >= 0.75, reasons });
}
