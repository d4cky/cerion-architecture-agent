import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fal } from "@/lib/falClient";
import { RENDERS_BUCKET } from "@/lib/storage";
import { buildZip, type ZipEntry } from "./zip";
import { DEFAULT_TRAINING_STEPS } from "./cohorts";

export const LORA_TRAINING_MODEL = "fal-ai/flux-lora-general-training";

/**
 * Assemble the cohort's winning renders into a single ZIP and upload it to fal storage, returning
 * the `images_data_url` the trainer expects. Render paths live in a private bucket, so we sign +
 * fetch each one server-side. Runs with the service-role client (cron context).
 */
export async function assembleDatasetZip(
  sb: SupabaseClient,
  renderPaths: string[],
): Promise<string> {
  const entries: ZipEntry[] = [];
  let i = 0;
  for (const path of renderPaths) {
    if (!path) continue;
    const { data: signed } = await sb.storage.from(RENDERS_BUCKET).createSignedUrl(path, 600);
    if (!signed?.signedUrl) continue;
    const res = await fetch(signed.signedUrl);
    if (!res.ok) continue;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const ext = path.toLowerCase().endsWith(".jpg") || path.toLowerCase().endsWith(".jpeg") ? "jpg" : "png";
    entries.push({ name: `img_${String(i++).padStart(3, "0")}.${ext}`, data: bytes });
  }
  if (entries.length === 0) throw new Error("no_dataset_images");

  const zip = buildZip(entries);
  const file = new File([zip.buffer as ArrayBuffer], "dataset.zip", { type: "application/zip" });
  return fal.storage.upload(file);
}

/** Kick off a flux LoRA training job. Returns the queue request id to poll later. */
export async function submitLoraTraining(
  imagesDataUrl: string,
  opts: { triggerWord?: string; steps?: number } = {},
): Promise<string> {
  const submitted = await fal.queue.submit(LORA_TRAINING_MODEL, {
    input: {
      images_data_url: imagesDataUrl,
      steps: opts.steps ?? DEFAULT_TRAINING_STEPS,
      ...(opts.triggerWord ? { trigger_word: opts.triggerWord } : {}),
    },
  });
  return submitted.request_id;
}

export type TrainingPoll =
  | { status: "pending" }
  | { status: "ready"; loraUrl: string }
  | { status: "error"; error: string };

/** Check an in-flight training job; when complete, return the diffusers LoRA file url. */
export async function pollLoraTraining(requestId: string): Promise<TrainingPoll> {
  const status = await fal.queue.status(LORA_TRAINING_MODEL, { requestId, logs: false });
  if (status.status !== "COMPLETED") return { status: "pending" };

  const res = (await fal.queue.result(LORA_TRAINING_MODEL, { requestId })) as {
    data?: { diffusers_lora_file?: { url?: string } };
    diffusers_lora_file?: { url?: string };
  };
  const loraUrl = res?.data?.diffusers_lora_file?.url ?? res?.diffusers_lora_file?.url;
  if (!loraUrl) return { status: "error", error: "no_lora_in_result" };
  return { status: "ready", loraUrl };
}
