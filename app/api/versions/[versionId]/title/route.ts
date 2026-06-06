import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { createClient } from "@/lib/supabase/server";

function cleanEnv(v?: string) {
  return v?.replace(/\s+#.*$/, "").replace(/\\+$/, "").trim() || undefined;
}

export async function POST(_req: Request, ctx: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await ctx.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: version } = await supabase
    .from("render_versions")
    .select("id, feedback_text, title")
    .eq("id", versionId)
    .single();

  if (!version) return NextResponse.json({ error: "not_found" }, { status: 404 });
  // Return cached title immediately — no regeneration needed.
  if (version.title) return NextResponse.json({ title: version.title });
  if (!version.feedback_text) return NextResponse.json({ title: null });

  const apiKey = cleanEnv(process.env.GOOGLE_API_KEY) ?? cleanEnv(process.env.GEMINI_API_KEY);
  if (!apiKey) return NextResponse.json({ title: null });

  const ai = new GoogleGenAI({ apiKey });
  let title: string | null = null;
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.0-flash",
      contents:
        `You are naming architectural visualization renders. Given this render instruction, generate a concise 2–5 word evocative title. ` +
        `Instruction: "${version.feedback_text}". ` +
        `Reply with ONLY the title — no quotes, no period, no explanation.`,
    });
    const raw = response.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    title = raw.trim().replace(/^["']+|["']+$/g, "").replace(/\.$/, "") || null;
  } catch {
    // Rate limit or transient error — return null, client will retry on next view.
    return NextResponse.json({ title: null });
  }

  if (title) {
    await supabase.from("render_versions").update({ title }).eq("id", versionId);
  }

  return NextResponse.json({ title });
}
