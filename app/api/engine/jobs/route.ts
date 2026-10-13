import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { engineJobSchema } from "@/lib/validation";
import { consumeRateLimit } from "@/lib/ratelimit";
import { readUserCapInputs } from "@/lib/usage/enforce";
import { costUsdFor } from "@/lib/engine/models/costs";
import { refusalBody, refusalEvent, releaseSpend, reserveRun, settleSpend } from "@/lib/usage/ledger";
import { canUseApp } from "@/lib/access";
import { logEvent } from "@/lib/events";
import { specById } from "@/lib/engine/models/registry";
import { requestFor, withinDraftCap } from "@/lib/engine/providers/catalog";
import { PROVIDERS } from "@/lib/engine/providers";
import { ProviderError } from "@/lib/engine/providers/types";
import { resolveStyleUrl, scrubDetail, statusForCode } from "@/lib/engine/gateway/jobs";
import { sealJob } from "@/lib/engine/gateway/token";
import type { GenerationInput } from "@/lib/engine/types";
import { logServerError } from "@/lib/ops/logServerError";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * The engine gateway: the only way a browser starts a model call. It names a model by its
 * neutral key; this route checks who is asking and what it will cost, builds the request for
 * whichever provider runs that model, queues it, and hands back a sealed job token. The provider,
 * its endpoint and its request id never leave the server.
 */
export async function POST(req: NextRequest) {
  // 1. A signed-in user with a verified email (no spend before verification — blocks scripted
  //    signup-and-burn where throwaway addresses each torch the per-user cap).
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!user.email_confirmed_at) return NextResponse.json({ error: "email_not_verified" }, { status: 403 });

  // 2. Rate limit new jobs (polls are separate and free).
  if (!(await consumeRateLimit(`${user.id}:engine`, Number(process.env.RATE_LIMIT_PER_MIN ?? 10))))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const parsed = engineJobSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const spec = specById(parsed.data.model);
  if (!spec || spec.status === "retired") return NextResponse.json({ error: "unknown_model" }, { status: 400 });

  // 3. Invite-only: unapproved users can't start anything, even by calling the API directly.
  const access = await readUserCapInputs(supabase, user.id);
  if (!canUseApp({ email: user.email, tier: access.tier, approved: access.approved }))
    return NextResponse.json({ error: "not_approved" }, { status: 403 });

  // 4. Build the concrete request. House style is resolved here, never sent by the browser.
  const service = createServiceClient();
  const { styleProjectId, ...rest } = parsed.data.input;
  const input: GenerationInput = { ...rest, mode: "cost" };
  const styleUrl = spec.usesHouseStyle && styleProjectId ? await resolveStyleUrl(service, user.id, styleProjectId) : undefined;
  const request = requestFor(spec.id, input, { styleUrl });

  // 5. Free-tier resolution cap, on the payload the model will actually receive.
  if ((process.env.MAX_RESOLUTION ?? "draft") !== "final" && !withinDraftCap(request.input))
    return NextResponse.json({ error: "resolution_exceeded" }, { status: 403 });

  // 6. Reserve the model's credits BEFORE queueing. spend_reserve_credits checks `used + credits <=
  //    grant` and books it in one critical section, so a Compare run's parallel submits can't all
  //    squeeze through on the same pre-run total. Plan-included tools draw on the daily allowance first.
  const reservation = await reserveRun(service, {
    userId: user.id,
    kind: "fal",
    costUsd: costUsdFor(spec.id),
    model: spec.id,
    target: request.endpoint,
  });
  if (!reservation.ok) {
    await logEvent(service, {
      userId: user.id,
      type: "spend_rejected",
      payload: refusalEvent(reservation),
    });
    return NextResponse.json(refusalBody(reservation), { status: 402 });
  }

  // 7. Queue it. Accepted → the reservation stands, tagged with the provider's request id for
  //    reconciliation; refused or unreachable → released, nobody pays for a job that never ran.
  let requestId: string;
  try {
    ({ requestId } = await PROVIDERS[request.provider].submit(request));
  } catch (e) {
    const err = e instanceof ProviderError ? e : new ProviderError("generation_failed", String(e));
    await releaseSpend(service, reservation.id);
    if (statusForCode(err.code) >= 500) logServerError({ route: "/api/engine/jobs", code: err.httpStatus || err.code, error: err });
    console.error("[engine] submit failed:", spec.id, err.httpStatus ?? 0, err.detail);
    await logEvent(service, {
      userId: user.id,
      type: "generate_failed",
      payload: { model: spec.id, cost_usd: 0, status: err.httpStatus ?? 0, failure_reason: err.code, detail: scrubDetail(err.detail) },
    });
    return NextResponse.json({ error: err.code }, { status: statusForCode(err.code) });
  }
  await settleSpend(service, reservation.id, { requestId });

  const job = sealJob({ u: user.id, k: spec.id, p: request.provider, e: request.endpoint, r: requestId, t: Date.now() });
  return NextResponse.json({ job, status: "queued" }, { status: 202, headers: { "Cache-Control": "no-store" } });
}
