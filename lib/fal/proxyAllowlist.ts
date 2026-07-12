/** Shared fal proxy allowlist — keep in sync with app/api/fal/[[...path]]/route.ts */

// Queue status/result URLs truncate endpoint ids to <owner>/<alias>. Seedream submit is
// `fal-ai/bytedance/seedream/v4.5/edit` but polls use `fal-ai/bytedance/requests/...`.
// Ideogram submit is `fal-ai/ideogram/v2` but polls use `fal-ai/ideogram/requests/...`.
export const ALLOWED_MODEL_PREFIXES = [
  "fal-ai/nano-banana-pro",
  "fal-ai/bytedance",
  "fal-ai/ideogram",
  // Spatial geometry engine. Submit ids are `fal-ai/flux-control-lora-{canny,depth}`; queue
  // status/result paths stay under `fal-ai/flux-control-lora-*`, so the shared prefix matches both.
  // Also covers the surgical-fill model `fal-ai/flux-lora-fill`.
  "fal-ai/flux-control-lora",
  "fal-ai/flux-lora",
] as const;

// fal SDK v1.6+ routes token refresh / storage upload through rest.fal.ai — not model paths.
export const ALLOWED_REST_PATHS = ["/tokens/", "/storage/upload/"] as const;

export function isFalProxyTargetAllowed(raw: string | null): raw is string {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    if (!/(\.|^)fal\.(run|ai)$/.test(u.hostname)) return false;
    if (ALLOWED_REST_PATHS.some((p) => u.pathname.startsWith(p))) return true;
    return ALLOWED_MODEL_PREFIXES.some((p) => u.pathname.includes(p));
  } catch {
    return false;
  }
}

/**
 * True only for a billable MODEL target (a generation submit) — not the fal REST paths
 * (`/tokens/`, `/storage/upload/`) which are free plumbing. The proxy uses this to decide
 * whether a successful POST should accrue spend in the ledger. Status polls are GET and are
 * excluded by the caller, so a `true` here on a POST means "a real generation was submitted".
 */
export function isFalModelTarget(raw: string | null): boolean {
  if (!isFalProxyTargetAllowed(raw)) return false;
  const u = new URL(raw);
  if (ALLOWED_REST_PATHS.some((p) => u.pathname.startsWith(p))) return false;
  return ALLOWED_MODEL_PREFIXES.some((p) => u.pathname.includes(p));
}
