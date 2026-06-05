import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, createPartFromBase64, createPartFromText } from "@google/genai";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const bodySchema = z.object({
  imageUrl: z.string().url(),
  instruction: z.string().min(1),
});

const SYSTEM_PROMPT =
  "You are a strict QC reviewer for architectural render edits. Compare the image to the " +
  "requested change. Score 0..1 for how well it satisfies the request. Penalize ignored " +
  "instructions, garbled text, warped geometry, unrealistic lighting/materials, artifacts. " +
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

  const rawApiKey = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
  const apiKey = rawApiKey ? rawApiKey.replace(/\\+$/, "").trim() : undefined;
  const enterpriseFlag =
    (process.env.GEMINI_USE_ENTERPRISE ?? process.env.GOOGLE_GENAI_USE_ENTERPRISE ?? "").toLowerCase();
  const useEnterprise = enterpriseFlag
    ? ["1", "true", "yes"].includes(enterpriseFlag)
    : (apiKey?.startsWith("AQ.") ?? false);
  const project = process.env.GOOGLE_CLOUD_PROJECT;
  const location = process.env.GOOGLE_CLOUD_LOCATION;
  if (!apiKey && !(useEnterprise && project && location))
    return NextResponse.json({ error: "qc_unavailable" }, { status: 503 });

  const imgRes = await fetch(imageUrl);
  if (!imgRes.ok) return NextResponse.json({ error: "image_fetch_failed" }, { status: 502 });
  const imgBytes = Buffer.from(await imgRes.arrayBuffer()).toString("base64");
  const mimeType = (imgRes.headers.get("content-type") ?? "image/png") as "image/png" | "image/jpeg";

  const ai = new GoogleGenAI(
    useEnterprise
      ? apiKey
        ? { enterprise: true, apiKey }
        : { enterprise: true, project, location }
      : { apiKey: apiKey! },
  );
  const response = await ai.models.generateContent({
    model: "gemini-2.0-flash",
    contents: [
      {
        role: "user",
        parts: [
          createPartFromText(SYSTEM_PROMPT),
          createPartFromText(`Requested change: "${instruction}"`),
          createPartFromBase64(imgBytes, mimeType),
        ],
      },
    ],
  });

  const raw = response.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
  const { score, reasons } = safeParseVerdict(raw);
  return NextResponse.json({ score, pass: score >= 0.75, reasons });
}
