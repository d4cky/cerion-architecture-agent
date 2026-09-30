import "server-only";
import { fal, ApiError } from "@fal-ai/client";
import { ProviderError, type EngineErrorCode, type Provider, type ProviderJobState, type ProviderRequest } from "./types";

// Server-only: the key is read here and nowhere else. No browser code path reaches this module —
// the engine gateway (app/api/engine/jobs) is the only way in.
if (process.env.FAL_KEY) fal.config({ credentials: process.env.FAL_KEY });

/** The configured SDK, for the server jobs that are inherently tied to this host (style training). */
export { fal as falSdk };

const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;
/** Seconds a request may wait in the upstream queue before it is dropped (and never billed). */
const START_TIMEOUT_S = Math.round(Number(process.env.NEXT_PUBLIC_MODEL_TIMEOUT_MS ?? 90_000) / 1000);

type Detail = { msg?: string; type?: string }[] | string | undefined;

/** Map an upstream failure to a code a browser may see; keep the raw text for our logs only. */
export function classifyFalError(e: unknown): ProviderError {
  if (e instanceof ProviderError) return e;
  if (e instanceof ApiError) {
    const body = (e.body ?? {}) as { detail?: Detail; error?: unknown };
    const detail = body.detail;
    const text = [
      e.message,
      typeof detail === "string" ? detail : Array.isArray(detail) ? detail.map((d) => `${d.type ?? ""} ${d.msg ?? ""}`).join("; ") : "",
      typeof body.error === "string" ? body.error : "",
    ].join(" ").trim();
    const lower = text.toLowerCase();
    let code: EngineErrorCode = "generation_failed";
    if (/content_policy|nsfw|safety|flagged/.test(lower)) code = "content_blocked";
    else if (/exhausted balance|user is locked|top up|insufficient/.test(lower)) code = "engine_unavailable";
    else if (e.status === 401 || e.status === 403 || e.status === 429 || e.status >= 502) code = "engine_unavailable";
    else if (e.status === 400 || e.status === 422) code = "invalid_input";
    return new ProviderError(code, text.slice(0, 500), e.status);
  }
  const message = e instanceof Error ? e.message : String(e);
  // fetch() failures and socket resets: the upstream never answered.
  return new ProviderError("engine_unavailable", message.slice(0, 500));
}

/** Pull the first output image URL out of any of the shapes the models answer with. */
export function outputUrlFrom(res: unknown): string | null {
  const r = (res ?? {}) as {
    data?: { images?: { url?: string }[]; image?: { url?: string } };
    images?: { url?: string }[];
    image?: { url?: string };
  };
  return r.data?.images?.[0]?.url ?? r.data?.image?.url ?? r.images?.[0]?.url ?? r.image?.url ?? null;
}

async function check(endpoint: string, requestId: string): Promise<ProviderJobState> {
  let status;
  try {
    status = await fal.queue.status(endpoint, { requestId, logs: false });
  } catch (e) {
    throw classifyFalError(e);
  }
  if (status.status === "IN_QUEUE") return { state: "queued", position: status.queue_position };
  if (status.status === "IN_PROGRESS") return { state: "running" };

  // COMPLETED covers success and failure alike; a failed request carries its error on the status
  // or throws when its result is read.
  const failed = (status as { error?: unknown }).error;
  if (typeof failed === "string" && failed) {
    const err = classifyFalError(new ApiError({ message: failed, status: 500, body: { error: failed } }));
    return { state: "failed", code: err.code, detail: err.detail };
  }
  try {
    const res = await fal.queue.result(endpoint, { requestId });
    const url = outputUrlFrom(res);
    if (!url) return { state: "failed", code: "generation_failed", detail: "no image in response" };
    return { state: "done", outputUrl: url };
  } catch (e) {
    const err = classifyFalError(e);
    return { state: "failed", code: err.code, detail: err.detail };
  }
}

export const falProvider: Provider = {
  name: "fal",

  async submit(req: ProviderRequest) {
    try {
      const queued = await fal.queue.submit(req.endpoint, { input: req.input, startTimeout: req.queueTimeoutS ?? START_TIMEOUT_S });
      return { requestId: queued.request_id };
    } catch (e) {
      throw classifyFalError(e);
    }
  },

  check,

  async run(req, opts = {}) {
    const { requestId } = await falProvider.submit(req);
    const deadline = Date.now() + (opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    let wait = 700;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, wait));
      wait = Math.min(2000, wait + 150);
      const state = await check(req.endpoint, requestId);
      if (state.state === "done") return state.outputUrl;
      if (state.state === "failed") throw new ProviderError(state.code, state.detail);
      opts.onQueue?.(state);
    }
    throw new ProviderError("generation_failed", "timed out");
  },
};
