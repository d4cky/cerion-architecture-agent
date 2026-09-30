import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { verifyApiToken, bearerFromHeader } from "@/lib/headless/auth";
import { headlessRenderSchema } from "@/lib/validation";
import { orchestrate, worstCaseCredits } from "@/lib/engine/orchestrator";
import { creditsFor } from "@/lib/engine/models/registry";
import { serverAdapters, worstCaseCostUsd } from "@/lib/engine/serverAdapters";
import { renderPath, publicUrl, RENDER_CACHE_SECONDS } from "@/lib/storage";
import { r2Put } from "@/lib/storage/r2";
import { persistRenderWithThumb } from "@/lib/thumbnail";
import { readUserCapInputs } from "@/lib/usage/enforce";
import { refusalBody, refusalEvent, releaseSpend, reserveCredits, settleCredits, settleSpend } from "@/lib/usage/ledger";
import { canUseApp } from "@/lib/access";
import { consumeRateLimit } from "@/lib/ratelimit";
import { logEvent } from "@/lib/events";
import type { AspectRatio, GenerationInput } from "@/lib/engine/types";

export const runtime = "nodejs";
export const maxDuration = 120; // a draft render + QC can run tens of seconds server-side

/**
 * Headless render for native CAD plugins. Authenticated by an API token (not a session). Reuses
 * the same engine, spend cap and rate limiting as the web app; provider keys stay server-side.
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

  // 5) Invite-only: an API token doesn't outlive revoked access. (The operator's profile is pinned
  //    to admin+approved by the profiles guard, so no email bypass is needed here.)
  const access = await readUserCapInputs(sb, userId);
  if (!canUseApp({ email: null, tier: access.tier, approved: access.approved }))
    return NextResponse.json({ error: "not_approved" }, { status: 403 });

  // 6) Active firm/user house style, if trained.
  const { data: lora } = await sb
    .from("firm_loras")
    .select("lora_url")
    .eq("status", "ready")
    .eq("user_id", userId)
    .not("lora_url", "is", null)
    .order("trained_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // 7) Reserve the worst case this render can cost (every selected model + QC), atomically against
  //    the tier cap and the global backstop, BEFORE doing any work. Settled to the actual cost after.
  //    Model selection only depends on whether there is a source, so reserve against that.
  const engineInput: GenerationInput = {
    instruction: b.instruction,
    inputType: b.inputKind,
    mode: b.mode,
    resolution: "draft",
    sourceImageUrl: b.sourceImageUrl,
    aspectRatio: b.aspectRatio as AspectRatio | undefined,
    geometryLock: true,
  };
  const adapters = serverAdapters({ styleUrl: (lora as { lora_url?: string } | null)?.lora_url ?? undefined });
  const hasSource = !!(b.sourceImageUrl || b.sourceImageB64);
  const worstCaseInput = { ...engineInput, sourceImageUrl: hasSource ? "pending-upload" : undefined };
  const reservation = await reserveCredits(sb, {
    userId,
    kind: "fal",
    costUsd: worstCaseCostUsd(worstCaseInput, adapters),
    credits: worstCaseCredits(worstCaseInput, adapters),
    target: "headless",
  });
  if (!reservation.ok) {
    await logEvent(sb, { userId, type: "spend_rejected", payload: { ...refusalEvent(reservation), via: "headless" } });
    return NextResponse.json(refusalBody(reservation), { status: 402 });
  }

  // 8) Resolve the source: an inline viewport capture is stored on our CDN first (the models
  //    fetch it from there), or the caller passed an image already on it.
  if (!engineInput.sourceImageUrl && b.sourceImageB64) {
    try {
      const b64 = b.sourceImageB64.replace(/^data:[^;]+;base64,/, "");
      const buf = Buffer.from(b64, "base64");
      const key = `${userId}/originals/${crypto.randomUUID()}-viewport.png`;
      await r2Put(key, buf, "image/png", RENDER_CACHE_SECONDS);
      engineInput.sourceImageUrl = publicUrl(key);
    } catch (e) {
      await releaseSpend(sb, reservation.id);
      console.error("[headless] capture upload failed:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "upload_failed" }, { status: 502 });
    }
  }

  let out: Awaited<ReturnType<typeof orchestrate>>;
  // Credits are charged per model that produced an image; the reservation held the worst case.
  let usedCredits = 0;
  try {
    out = await orchestrate(engineInput, { onCandidate: (r) => (usedCredits += creditsFor(r.modelId)) }, { adapters });
  } catch (e) {
    await releaseSpend(sb, reservation.id);
    console.error("[headless] render failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "render_failed" }, { status: 502 });
  }
  // Charge what the engine actually spent — failed model calls cost nothing, so a total failure
  // settles to ~0 rather than holding the whole reservation.
  await settleSpend(sb, reservation.id, { costUsd: out.totalCostUsd });
  await settleCredits(sb, reservation.id, usedCredits);
  // Failures are `${modelKey}: ${engineCode}` — neutral by construction, safe to return.
  if (!out.winner) return NextResponse.json({ error: "render_failed", details: out.failures }, { status: 502 });

  // 9) Persist the winning image and record the version.
  const versionId = crypto.randomUUID();
  const path = renderPath(userId, b.projectId, versionId);
  try {
    await persistRenderWithThumb(path, out.winner.imageUrl);
  } catch (e) {
    console.error("[headless] persist failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "persist_failed" }, { status: 502 });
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

  const signedUrl = publicUrl(path);
  return NextResponse.json({
    versionId,
    imageUrl: signedUrl,
    qcScore: out.winner.qc.score,
    passedThreshold: out.passedThreshold,
    credits: usedCredits,
  });
}
