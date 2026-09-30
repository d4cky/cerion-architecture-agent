import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { enhanceVersionSchema } from "@/lib/validation";
import { publicUrl } from "@/lib/storage";
import { readImageSize } from "@/lib/engine/imageSize";
import { ENHANCE_STEP } from "@/lib/engine/models/registry";
import { ENHANCE_ROUTE } from "@/lib/engine/providers/catalog";
import { PROVIDERS } from "@/lib/engine/providers";
import { ProviderError } from "@/lib/engine/providers/types";
import { sealJob } from "@/lib/engine/gateway/token";
import { statusForCode } from "@/lib/engine/gateway/jobs";
import { readUserCapInputs } from "@/lib/usage/enforce";
import { releaseSpend, reserveRun, settleSpend } from "@/lib/usage/ledger";
import { canUseApp } from "@/lib/access";
import { logEvent } from "@/lib/events";

// Submit-only: queues the 4K enhance and returns a sealed job token immediately. The client then
// polls the sibling `result` route until it lands, so no function is held open for the
// multi-minute render. Node runtime is required for the Buffer-based image-size read.
export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ versionId: string }> },
) {
  const { versionId: sourceVersionId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!user.email_confirmed_at) return NextResponse.json({ error: "email_not_verified" }, { status: 403 });

  const parsed = enhanceVersionSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const { projectId } = parsed.data;

  const { data: project } = await supabase
    .from("projects")
    .select("id, deleted_at")
    .eq("id", projectId)
    .single();
  if (!project || project.deleted_at) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const { data: source } = await supabase
    .from("render_versions")
    .select("id, parent_id, feedback_text, image_url, source, resolution")
    .eq("id", sourceVersionId)
    .eq("project_id", projectId)
    .single();
  if (!source) return NextResponse.json({ error: "version_not_found" }, { status: 404 });
  if (source.parent_id === null && source.feedback_text === null) {
    return NextResponse.json({ error: "base_version_cannot_be_enhanced" }, { status: 400 });
  }
  if (source.source === "final" || source.resolution === "final") {
    return NextResponse.json({ error: "already_enhanced" }, { status: 400 });
  }
  if (!source.image_url) return NextResponse.json({ error: "missing_image" }, { status: 400 });

  // Same admission as every other paid call: approved account, then the price reserved against
  // the daily cap before anything is queued.
  const access = await readUserCapInputs(supabase, user.id);
  if (!canUseApp({ email: user.email, tier: access.tier, approved: access.approved }))
    return NextResponse.json({ error: "not_approved" }, { status: 403 });

  const service = createServiceClient();
  // 4K Enhance is plan-included: it uses the daily allowance first, then the budget.
  const reservation = await reserveRun(service, {
    userId: user.id,
    kind: "fal",
    costUsd: ENHANCE_STEP.costUsd,
    model: ENHANCE_STEP.id,
    target: ENHANCE_ROUTE.endpoint,
  });
  if (!reservation.ok) {
    await logEvent(service, {
      userId: user.id,
      type: "spend_rejected",
      payload: { reason: reservation.reason, spent: reservation.spentUsd, cap: reservation.capUsd, cost: reservation.costUsd, via: "enhance" },
    });
    return NextResponse.json(
      { error: reservation.reason, spent: reservation.spentUsd, cap: reservation.capUsd, cost: reservation.costUsd, resetsAt: reservation.resetsAt },
      { status: 402 },
    );
  }

  const sourceUrl = publicUrl(source.image_url);
  try {
    const request = {
      endpoint: ENHANCE_ROUTE.endpoint,
      input: ENHANCE_ROUTE.build(sourceUrl, await readImageSize(sourceUrl)),
      queueTimeoutS: 600,
    };
    const { requestId } = await PROVIDERS[ENHANCE_ROUTE.provider].submit(request);
    await settleSpend(service, reservation.id, { requestId });
    const job = sealJob({ u: user.id, k: ENHANCE_STEP.id, p: ENHANCE_ROUTE.provider, e: request.endpoint, r: requestId, t: Date.now() });
    return NextResponse.json({ job }, { status: 202 });
  } catch (e) {
    await releaseSpend(service, reservation.id);
    const err = e instanceof ProviderError ? e : new ProviderError("generation_failed", String(e));
    console.error("[enhance] submit failed:", err.detail);
    return NextResponse.json({ error: "enhance_submit_failed", code: err.code }, { status: statusForCode(err.code) });
  }
}
