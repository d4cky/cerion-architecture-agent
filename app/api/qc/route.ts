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

function cleanEnvValue(value?: string) {
  if (!value) return undefined;
  return value.replace(/\s+#.*$/, "").replace(/\\+$/, "").trim();
}

function isServiceDisabledError(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  return /SERVICE_DISABLED|Agent Platform API has not been used|aiplatform\.googleapis\.com/i.test(text);
}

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

  const devApiKey = cleanEnvValue(process.env.GOOGLE_API_KEY);
  const geminiApiKey = cleanEnvValue(process.env.GEMINI_API_KEY);
  const apiKey = devApiKey ?? (geminiApiKey && !geminiApiKey.startsWith("AQ.") ? geminiApiKey : undefined);
  const accessToken = cleanEnvValue(
    process.env.GEMINI_ACCESS_TOKEN ?? process.env.GOOGLE_GENAI_ACCESS_TOKEN,
  );
  const enterpriseFlag = cleanEnvValue(
    process.env.GEMINI_USE_ENTERPRISE ?? process.env.GOOGLE_GENAI_USE_ENTERPRISE,
  )?.toLowerCase();
  const useEnterprise = enterpriseFlag
    ? ["1", "true", "yes"].includes(enterpriseFlag)
    : Boolean(accessToken) || (geminiApiKey?.startsWith("AQ.") ?? false);
  const project = process.env.GOOGLE_CLOUD_PROJECT;
  const location = process.env.GOOGLE_CLOUD_LOCATION;
  if (useEnterprise && accessToken && !(project && location))
    return NextResponse.json({ error: "qc_unavailable" }, { status: 503 });
  if (!apiKey && !geminiApiKey && !accessToken && !(useEnterprise && project && location))
    return NextResponse.json({ error: "qc_unavailable" }, { status: 503 });

  const imgRes = await fetch(imageUrl);
  if (!imgRes.ok) return NextResponse.json({ error: "image_fetch_failed" }, { status: 502 });
  const imgBytes = Buffer.from(await imgRes.arrayBuffer()).toString("base64");
  const mimeType = (imgRes.headers.get("content-type") ?? "image/png") as "image/png" | "image/jpeg";

  const requestContents = [
    {
      role: "user",
      parts: [
        createPartFromText(SYSTEM_PROMPT),
        createPartFromText(`Requested change: "${instruction}"`),
        createPartFromBase64(imgBytes, mimeType),
      ],
    },
  ];

  async function generateWithClient(options: ConstructorParameters<typeof GoogleGenAI>[0]) {
    const ai = new GoogleGenAI(options);
    return ai.models.generateContent({ model: "gemini-2.0-flash", contents: requestContents as never });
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
          : geminiApiKey && geminiApiKey.startsWith("AQ.")
            ? { enterprise: true, apiKey: geminiApiKey }
            : { enterprise: true, project, location }
        : { apiKey: apiKey! },
    );

    const raw = response.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
    const { score, reasons } = safeParseVerdict(raw);
    return NextResponse.json({ score, pass: score >= 0.75, reasons });
  } catch (error) {
    if (useEnterprise && apiKey && isServiceDisabledError(error)) {
      const fallback = await generateWithClient({ apiKey });
      const raw = fallback.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
      const { score, reasons } = safeParseVerdict(raw);
      return NextResponse.json({ score, pass: score >= 0.75, reasons });
    }

    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "qc_unavailable", detail: message }, { status: 503 });
  }
}
