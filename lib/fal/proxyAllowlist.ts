/** Shared fal proxy allowlist — the model catalog is the source of truth. */
import { ALL_SUBMIT_IDS, POLL_ROOTS } from "@/lib/engine/models/registry";


/**
 * Exact submit ids for every model the browser may call, and the queue-poll roots those models
 * report under — both derived from the model registry, so the allowlist can never drift from
 * the catalog. Add a model in `lib/engine/models/registry.ts` and it is admitted here.
 *
 * Exact, never prefix. A prefix match admits anything sharing the string: the LoRA training
 * endpoint sits under `fal-ai/flux-lora`, and every future Seedream under `fal-ai/bytedance` —
 * both would be waved through and then priced as a catalog model by the spend ledger.
 */
export const ALLOWED_MODEL_IDS: readonly string[] = ALL_SUBMIT_IDS;
export const ALLOWED_POLL_ROOTS: readonly string[] = POLL_ROOTS;

// fal SDK v1.6+ routes token refresh / storage upload through rest.fal.ai — not model paths.
export const ALLOWED_REST_PATHS = ["/tokens/", "/storage/upload/"] as const;

/** `<root>/requests/<id>` and `<root>/requests/<id>/status` — nothing else. */
const POLL_PATH = /^(?<root>.+)\/requests\/[A-Za-z0-9_-]+(?:\/status)?$/;

const normalize = (pathname: string) => pathname.replace(/^\/+/, "").replace(/\/+$/, "");

const isSubmitPath = (path: string) => ALLOWED_MODEL_IDS.includes(path);

function isPollPath(path: string): boolean {
  const root = POLL_PATH.exec(path)?.groups?.root;
  return !!root && ALLOWED_POLL_ROOTS.includes(root);
}

export function isFalProxyTargetAllowed(raw: string | null): raw is string {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    if (!/(\.|^)fal\.(run|ai)$/.test(u.hostname)) return false;
    if (ALLOWED_REST_PATHS.some((p) => u.pathname.startsWith(p))) return true;
    const path = normalize(u.pathname);
    return isSubmitPath(path) || isPollPath(path);
  } catch {
    return false;
  }
}

/**
 * True only for a billable MODEL submit — not the fal REST plumbing (`/tokens/`,
 * `/storage/upload/`) and not a queue poll. The proxy uses this to decide whether a successful
 * POST accrues spend in the ledger, so a poll or a cancel can never book a second charge for a
 * generation that was already billed at submit.
 */
export function isFalModelTarget(raw: string | null): boolean {
  if (!isFalProxyTargetAllowed(raw)) return false;
  return isSubmitPath(normalize(new URL(raw).pathname));
}
