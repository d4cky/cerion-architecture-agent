import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchWithRetry, publicUrl, RENDER_CACHE_SECONDS } from "@/lib/storage";
import { r2Put } from "@/lib/storage/r2";
import { PROVIDERS } from "../providers";
import type { EngineErrorCode, ProviderJobState } from "../providers/types";
import type { JobClaims } from "./token";

/**
 * Server half of the engine gateway, shared by the job routes and the enhance routes.
 *
 * The browser sees only what this module returns: a neutral status, an error code, and — once a
 * render lands — a URL on our own CDN. Provider request ids, endpoints, output URLs and error
 * text stay on the server.
 */

export type JobView =
  | { status: "queued"; position?: number }
  | { status: "running" }
  | { status: "done"; imageUrl: string }
  | { status: "failed"; error: EngineErrorCode };

const OUTPUT_MAX_BYTES = 60 * 1024 * 1024;

const EXT_FOR_TYPE: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/**
 * Render candidates live under one top-level prefix (not the user's own) so one nightly purge
 * (/api/cron/purge-outputs) can expire the ones nobody kept — a kept render is copied to its
 * version key by /api/versions. Account deletion sweeps `outputs/<userId>/` as well as `<userId>/`.
 */
export const OUTPUTS_PREFIX = "outputs/";

/** Candidates older than this are deleted — the Privacy Policy's "purged within 30 days". */
export const OUTPUT_RETENTION_DAYS = 30;

/**
 * Copy a finished output from the provider to our storage and return its public CDN URL.
 * Keyed deterministically by the job, so a repeated poll rewrites the same object instead of
 * minting a second one.
 */
export async function persistJobOutput(claims: JobClaims, outputUrl: string): Promise<string> {
  const res = await fetchWithRetry(outputUrl);
  const type = (res.headers.get("content-type") ?? "image/png").split(";")[0].trim().toLowerCase();
  const ext = EXT_FOR_TYPE[type];
  if (!ext) throw new Error(`unexpected output type ${type}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0 || buf.length > OUTPUT_MAX_BYTES) throw new Error(`unexpected output size ${buf.length}`);
  const id = createHash("sha256").update(`${claims.p}:${claims.e}:${claims.r}`).digest("hex").slice(0, 32);
  const key = `${OUTPUTS_PREFIX}${claims.u}/${id}.${ext}`;
  await r2Put(key, buf, type, RENDER_CACHE_SECONDS);
  return publicUrl(key);
}

/** Where the job is now, from the provider that runs it. Throws ProviderError when unreachable. */
export async function checkJob(claims: JobClaims): Promise<ProviderJobState> {
  return PROVIDERS[claims.p].check(claims.e, claims.r);
}

/** A provider state as the browser may see it (persisting the output when it has landed). */
export async function viewJob(claims: JobClaims): Promise<{ view: JobView; failure?: { code: EngineErrorCode; detail: string } }> {
  const state = await checkJob(claims);
  switch (state.state) {
    case "queued":
      return { view: { status: "queued", position: state.position } };
    case "running":
      return { view: { status: "running" } };
    case "failed":
      return { view: { status: "failed", error: state.code }, failure: { code: state.code, detail: state.detail } };
    case "done":
      return { view: { status: "done", imageUrl: await persistJobOutput(claims, state.outputUrl) } };
  }
}

/**
 * The newest trained house style the user may apply to this project: a project-specific one
 * first, then their own or their firm's latest. Service client with the same scoping the
 * `firm_loras` RLS policy applies, because the weights' location is not readable by browsers.
 */
export async function resolveStyleUrl(service: SupabaseClient, userId: string, projectId: string): Promise<string | undefined> {
  const { data: profile } = await service.from("profiles").select("org_id").eq("id", userId).maybeSingle();
  const orgId = (profile as { org_id?: string | null } | null)?.org_id ?? null;
  const owner = orgId ? `user_id.eq.${userId},org_id.eq.${orgId}` : `user_id.eq.${userId}`;
  const { data } = await service
    .from("firm_loras")
    .select("lora_url, project_id, trained_at")
    .eq("status", "ready")
    .not("lora_url", "is", null)
    .or(owner)
    .order("trained_at", { ascending: false })
    .limit(20);
  const list = (data ?? []) as { lora_url: string; project_id: string | null }[];
  const pick = list.find((l) => l.project_id === projectId) ?? list[0];
  return pick?.lora_url ?? undefined;
}

/**
 * Upstream text, safe to keep in our own logs and events: URLs and vendor hostnames removed, so
 * even an audit row a user could export never names the host.
 */
export function scrubDetail(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, "<url>")
    .replace(/\bfal(?:[-_.](?:ai|run|media))?\b[\w./-]*/gi, "upstream")
    .slice(0, 300);
}

/** HTTP status for an engine error code on a submit. */
export function statusForCode(code: EngineErrorCode): number {
  if (code === "invalid_input" || code === "content_blocked") return 422;
  if (code === "engine_unavailable") return 503;
  return 502;
}
