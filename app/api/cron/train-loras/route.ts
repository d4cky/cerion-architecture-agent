import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { logEvent } from "@/lib/events";
import { selectTrainableCohorts } from "@/lib/flywheel/cohorts";
import { assembleDatasetZip, submitLoraTraining, pollLoraTraining } from "@/lib/flywheel/training";

export const runtime = "nodejs";
export const maxDuration = 60; // assembling dataset zips + uploading can take a while

// Bound cost: never launch more than a couple of training jobs per tick.
const MAX_JOBS_PER_RUN = 2;
const TRIGGER_WORD = "cerionstyle";

/** Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`. Reject anything else. */
function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

async function handle(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sb = createServiceClient(); // bypasses RLS — this is a cross-firm background worker

  // 1) Advance in-flight training jobs.
  let advanced = 0;
  const { data: inFlight } = await sb.from("firm_loras").select("id, request_id").eq("status", "training");
  for (const job of inFlight ?? []) {
    if (!job.request_id) continue;
    const poll = await pollLoraTraining(job.request_id);
    if (poll.status === "ready") {
      await sb
        .from("firm_loras")
        .update({ status: "ready", lora_url: poll.loraUrl, trained_at: new Date().toISOString() })
        .eq("id", job.id);
      advanced++;
    } else if (poll.status === "error") {
      await sb.from("firm_loras").update({ status: "failed", error: poll.error }).eq("id", job.id);
    }
  }

  // 2) Detect new trainable cohorts and kick off training.
  const { data: assets } = await sb
    .from("training_assets")
    .select("id, user_id, org_id, winning_render_url");
  const { data: loras } = await sb.from("firm_loras").select("org_id, user_id, status");
  const cohorts = selectTrainableCohorts(
    (assets ?? []).map((a) => ({ id: a.id, user_id: a.user_id, org_id: a.org_id })),
    loras ?? [],
  );

  let started = 0;
  for (const cohort of cohorts.slice(0, MAX_JOBS_PER_RUN)) {
    const scope = cohort.scope === "org" ? { org_id: cohort.id, user_id: null } : { org_id: null, user_id: cohort.id };
    const { data: row } = await sb
      .from("firm_loras")
      .insert({ ...scope, status: "pending", asset_count: cohort.assetIds.length, trigger_word: TRIGGER_WORD })
      .select()
      .single();
    if (!row) continue;
    try {
      const paths = (assets ?? [])
        .filter((a) => cohort.assetIds.includes(a.id))
        .map((a) => a.winning_render_url as string | null)
        .filter((p): p is string => Boolean(p));
      const zipUrl = await assembleDatasetZip(paths);
      const requestId = await submitLoraTraining(zipUrl, { triggerWord: TRIGGER_WORD });
      await sb.from("firm_loras").update({ status: "training", request_id: requestId }).eq("id", row.id);
      started++;
    } catch (e) {
      await sb.from("firm_loras").update({ status: "failed", error: (e as Error).message }).eq("id", row.id);
    }
  }

  // Record every tick. With no training assets a healthy run and a silently failing one look
  // identical from outside — this event is the only evidence the worker ran at all, and its
  // absence over a day is the signal that CRON_SECRET is unset or the schedule is not firing.
  await logEvent(sb, {
    type: "cron_train_loras",
    payload: { advanced, started, eligibleCohorts: cohorts.length },
  });

  return NextResponse.json({ advanced, started, eligibleCohorts: cohorts.length });
}

export const GET = handle;
export const POST = handle;
