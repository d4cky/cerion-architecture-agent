import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { recordVersionSchema } from "@/lib/validation";
import { renderPath, publicUrl } from "@/lib/storage";
import { persistRenderWithThumb } from "@/lib/thumbnail";
import { costUsdFor } from "@/lib/engine/models/costs";
import { specById } from "@/lib/engine/models/registry";
import { consumeRateLimit } from "@/lib/ratelimit";
import { logEvent } from "@/lib/events";
import { generateAndPersistVersionTitle } from "@/lib/title/generate";
import { logServerError } from "@/lib/ops/logServerError";

// Records a finished, browser-generated version: copies the winning image from the engine's
// output area on our CDN to the version's permanent key (plus a thumbnail) and inserts the row.
// No model calls happen here.
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Anti-spam: each save persists an image to storage. Generous cap (board "Generate
  // All" can legitimately save several at once) but blocks bulk storage abuse.
  if (!(await consumeRateLimit(`${user.id}:version`, 80)))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const parsed = recordVersionSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const b = parsed.data;
  // Only a model key the registry knows (or the in-app editor) may be recorded as the author.
  if (b.modelUsed !== "editor" && !specById(b.modelUsed))
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  // Ownership check (RLS returns null if not owned). Block writes on trashed projects.
  const { data: project } = await supabase
    .from("projects")
    .select("id, deleted_at")
    .eq("id", b.projectId)
    .single();
  if (!project || project.deleted_at) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const versionId = crypto.randomUUID();
  const path = renderPath(user.id, b.projectId, versionId);

  // Our cost comes from the server's own table, never the client (browsers don't know it): a client
  // could otherwise report $0 and hide spend from the operator's views. Falls back to the reported
  // value only for a model the table doesn't know.
  const estimated = costUsdFor(b.modelUsed);
  const costUsd = estimated > 0 ? estimated : b.costUsd;

  try {
    await persistRenderWithThumb(path, b.imageUrl); // engine output -> the version's permanent key + thumb
  } catch (e) {
    logServerError({ route: "/api/versions", code: 502, error: e });
    console.error("[versions] persist failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "persist_failed" }, { status: 502 });
  }

  const { data: version, error } = await supabase
    .from("render_versions")
    .insert({
      id: versionId,
      project_id: b.projectId,
      parent_id: b.parentVersionId ?? null,
      feedback_text: b.instruction,
      image_url: path,
      model_used: b.modelUsed,
      qc_score: b.qcScore,
      status: "ready",
      resolution: b.resolution,
      cost_usd: costUsd,
      aspect_ratio: b.aspectRatio ?? null,
      seedream_size: b.seedreamSize ?? null,
      batch_id: b.batchId ?? null,
      generator_label: b.generatorLabel ?? null,
      source: b.source,
      is_winner: b.isWinner,
      edit_recipe: b.editRecipe ?? null,
      created_by: user.id,
      author_email: user.email ?? null,
    })
    .select()
    .single();
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });

  await logEvent(supabase, {
    userId: user.id,
    projectId: b.projectId,
    versionId,
    type: "generate_done",
    payload: { model: b.modelUsed, score: b.qcScore, cost: costUsd, passedThreshold: b.passedThreshold },
  });

  const signedUrl = publicUrl(path);
  const responseBody = { ...version, signedUrl, passedThreshold: b.passedThreshold };

  // Generate AI title in the background so the viewer updates even if the client effect misses.
  void generateAndPersistVersionTitle(supabase, versionId, b.instruction, user.id).catch((err) => {
    console.error("[versions] title generation failed:", err instanceof Error ? err.message : err);
  });

  return NextResponse.json(responseBody);
}
