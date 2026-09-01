/** Shared fal proxy allowlist — keep in sync with app/api/fal/[[...path]]/route.ts */

/**
 * Exact submit ids for every model the browser may call.
 *
 * Exact, never prefix. A prefix match admits anything sharing the string: the LoRA training
 * endpoint sits under `fal-ai/flux-lora`, and every future Seedream sits under
 * `fal-ai/bytedance` — both would be waved through and then booked at a catalog model's price,
 * because `estimateCostForFalTarget` prices by family. Add a model here and in
 * `lib/engine/adapters.ts` together, or it cannot run.
 */
export const ALLOWED_MODEL_IDS = [
  "fal-ai/nano-banana-pro",
  "fal-ai/nano-banana-pro/edit",
  "fal-ai/bytedance/seedream/v4.5/edit",
  "fal-ai/ideogram/v2",
  // Spatial geometry engine (structural conditioning) + the surgical masked-fill model.
  "fal-ai/flux-control-lora-canny",
  "fal-ai/flux-control-lora-depth",
  "fal-ai/flux-lora-fill",
] as const;

/**
 * Queue status/result URLs truncate the endpoint id to `<owner>/<alias>`, so a poll path can
 * never be matched against the submit ids above. Seedream submits as
 * `fal-ai/bytedance/seedream/v4.5/edit` but polls under `fal-ai/bytedance`; Ideogram submits
 * `fal-ai/ideogram/v2` but polls under `fal-ai/ideogram`. Models whose submit id is already
 * `<owner>/<alias>` poll under that same root.
 */
export const ALLOWED_POLL_ROOTS = [
  "fal-ai/nano-banana-pro",
  "fal-ai/bytedance",
  "fal-ai/ideogram",
  "fal-ai/flux-control-lora-canny",
  "fal-ai/flux-control-lora-depth",
  "fal-ai/flux-lora-fill",
] as const;

// fal SDK v1.6+ routes token refresh / storage upload through rest.fal.ai — not model paths.
export const ALLOWED_REST_PATHS = ["/tokens/", "/storage/upload/"] as const;

/** `<root>/requests/<id>` and `<root>/requests/<id>/status` — nothing else. */
const POLL_PATH = /^(?<root>.+)\/requests\/[A-Za-z0-9_-]+(?:\/status)?$/;

const normalize = (pathname: string) => pathname.replace(/^\/+/, "").replace(/\/+$/, "");

const isSubmitPath = (path: string) => (ALLOWED_MODEL_IDS as readonly string[]).includes(path);

function isPollPath(path: string): boolean {
  const root = POLL_PATH.exec(path)?.groups?.root;
  return !!root && (ALLOWED_POLL_ROOTS as readonly string[]).includes(root);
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
