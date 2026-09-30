import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveGeminiAuth } from "@/lib/gemini/auth";
import { generateAndPersistVersionTitle } from "@/lib/title/generate";

export async function POST(_req: Request, ctx: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await ctx.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Select * so this still works if migration 0006 hasn't been applied yet (no title column).
  const { data: version, error: loadError } = await supabase
    .from("render_versions")
    .select("*")
    .eq("id", versionId)
    .single();

  if (loadError || !version) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const cachedTitle = (version as { title?: string | null }).title;
  if (cachedTitle) return NextResponse.json({ title: cachedTitle });
  if (!version.feedback_text) return NextResponse.json({ title: null });

  if (resolveGeminiAuth().mode === "unavailable") {
    return NextResponse.json({ error: "title_unavailable" }, { status: 503 });
  }

  try {
    const title = await generateAndPersistVersionTitle(supabase, versionId, version.feedback_text);
    if (!title) {
      return NextResponse.json({ error: "title_generation_failed" }, { status: 502 });
    }
    return NextResponse.json({ title });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const schemaMissing = /column.*title.*does not exist/i.test(message);
    if (!schemaMissing) console.error("[title] generation failed:", message);
    return NextResponse.json(
      {
        error: schemaMissing ? "schema_outdated" : "title_generation_failed",
        ...(schemaMissing ? { detail: "Run supabase/migrations/0006_version_title.sql on your Supabase project" } : {}),
      },
      { status: schemaMissing ? 503 : 502 },
    );
  }
}
