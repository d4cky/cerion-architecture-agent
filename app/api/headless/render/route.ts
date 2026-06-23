import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { verifyApiToken, bearerFromHeader } from "@/lib/headless/auth";
import { headlessRenderSchema } from "@/lib/validation";
import { orchestrate } from "@/lib/engine/orchestrator";
import { fal } from "@/lib/falClient";
import { renderPath, signDownload } from "@/lib/storage";
import { persistRenderWithThumb } from "@/lib/thumbnail";
import { aggregateCost, aggregateAiCost, todayStartIso } from "@/lib/spend";
import { evaluateSpend, readUserCapInputs, sumGlobalTodayCostUsd } from "@/lib/usage/enforce";
import { consumeRateLimit } from "@/lib/ratelimit";
import { logEvent } from "@/lib/events";
import type { AspectRatio } from "@/lib/engine/types";

export const runtime = "nodejs";
export const maxDuration = 120; // a draft render + QC can run tens of seconds server-side

/** Sum today's (UTC) spend for a user — fal renders (by project) + AI calls (by user_id).
 *  Service client = no RLS, so we filter explicitly. Mirrors the RLS-scoped sumTodayCostUsd. */
async function spentTodayUsd(sb: ReturnType<typeof createServiceClient>, userId: string): Promise<number> {
  const since = todayStartIso();
  const { data: projs } = await sb.from("projects").select("id").eq("user_id", userId);
  const ids = (projs ?? []).map((p) => p.id);
  const [renders, ai] = await Promise.all([
    ids.length
      ? sb.from("render_versions").select("cost_usd").in("project_id", ids).gte("created_at", since)
      : Promise.resolve({ data: [] as { cost_usd?: number | null }[] }),
    sb.from("events").select("payload").eq("type", "ai_call").eq("user_id", userId).gte("created_at", since),
  ]);
  return aggregateCost(renders.data ?? []) + aggregateAiCost(ai.data ?? []);
}

/**
 * Headless render for native CAD plugins. Authenticated by an API token (not a session). Reuses
 * the same engine, spend cap and rate limiting as the web app; the FAL_KEY stays server-side.
 */
export async function POST(req: NextRequest) {
  const sb = createServiceClient();

  // 1) Token auth.
  const auth = await verifyApiToken(sb, bearerFromHeader(req.headers.get("authorization")));
  if (!auth) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { userId } = auth;

  // 2) Rate limit (shared in-memory limiter, keyed per user).
  if (!(await consumeRateLimit(`${userId}:headless`, Number(process.env.RATE_LIMIT_PER_MIN ?? 10))))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  // 3) Validate.
  const parsed = headlessRenderSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const b = parsed.data;

  // 4) Ownership — the project must belong to the token's user.
  const { data: project } = await sb
    .from("projects")
    .select("id, user_id, deleted_at")
    .eq("id", b.projectId)
    .maybeSingle();
  if (!project || project.user_id !== userId || project.deleted_at)
    return NextResponse.json({ error: "forbidden" }, { status: 403 });

  // 5) Daily spend cap — tier per-user cap + global backstop (same rule the proxy enforces).
  const [userSpent, globalSpent, capInputs] = await Promise.all([
    spentTodayUsd(sb, userId),
    sumGlobalTodayCostUsd(sb),
    readUserCapInputs(sb, userId),
  ]);
  const decision = evaluateSpend({
    tier: capInputs.tier,
    profileCap: capInputs.profileCap,
    userSpent,
    globalSpent,
  });
  if (!decision.ok) {
    await logEvent(sb, {
      userId,
      type: "spend_rejected",
      payload: { reason: decision.reason, spent: decision.spent, cap: decision.cap, via: "headless" },
    });
    return NextResponse.json({ error: decision.reason, spent: decision.spent, cap: decision.cap }, { status: 402 });
  }

  // 6) Resolve the source: inline viewport capture (uploaded to fal) or a hosted fal URL.
  let sourceImageUrl = b.sourceImageUrl;
  if (!sourceImageUrl && b.sourceImageB64) {
    try {
      const b64 = b.sourceImageB64.replace(/^data:[^;]+;base64,/, "");
      const buf = Buffer.from(b64, "base64");
      const file = new File([buf], "viewport.png", { type: "image/png" });
      sourceImageUrl = await fal.storage.upload(file);
    } catch (e) {
      return NextResponse.json({ error: `upload_failed: ${(e as Error).message}` }, { status: 502 });
    }
  }

  // 7) Active firm/user LoRA, if trained.
  const { data: lora } = await sb
    .from("firm_loras")
    .select("lora_url")
    .eq("status", "ready")
    .eq("user_id", userId)
    .not("lora_url", "is", null)
    .order("trained_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // 8) Render through the shared engine (spatial conditioning + QC + winner pick).
  const out = await orchestrate({
    instruction: b.instruction,
    inputType: b.inputKind,
    mode: b.mode,
    resolution: "draft",
    sourceImageUrl,
    aspectRatio: b.aspectRatio as AspectRatio | undefined,
    geometryLock: true,
    loraUrl: (lora as { lora_url?: string } | null)?.lora_url ?? undefined,
  });
  if (!out.winner) return NextResponse.json({ error: "render_failed", details: out.failures }, { status: 502 });

  // 9) Persist the winning image and record the version.
  const versionId = crypto.randomUUID();
  const path = renderPath(userId, b.projectId, versionId);
  try {
    await persistRenderWithThumb(sb, path, out.winner.imageUrl);
  } catch (e) {
    return NextResponse.json({ error: `persist_failed: ${(e as Error).message}` }, { status: 502 });
  }

  const { error } = await sb
    .from("render_versions")
    .insert({
      id: versionId,
      project_id: b.projectId,
      feedback_text: b.instruction,
      image_url: path,
      model_used: out.winner.modelId,
      qc_score: out.winner.qc.score,
      status: "ready",
      resolution: "draft",
      cost_usd: out.totalCostUsd,
      source: "revise",
      created_by: userId,
    })
    .select("id")
    .single();
  if (error) return NextResponse.json({ error: "save_failed" }, { status: 500 });

  await logEvent(sb, {
    userId,
    projectId: b.projectId,
    versionId,
    type: "headless_render",
    payload: { camera: b.camera ?? null, model: out.winner.modelId },
  });

  const signedUrl = await signDownload(sb, path);
  return NextResponse.json({
    versionId,
    imageUrl: signedUrl,
    qcScore: out.winner.qc.score,
    passedThreshold: out.passedThreshold,
    costUsd: out.totalCostUsd,
  });
}
