/** Shared fal proxy allowlist — keep in sync with app/api/fal/[[...path]]/route.ts */

// Queue status/result URLs truncate endpoint ids to <owner>/<alias>. Seedream submit is
// `fal-ai/bytedance/seedream/v4.5/edit` but polls use `fal-ai/bytedance/requests/...`.
// Ideogram submit is `fal-ai/ideogram/v2` but polls use `fal-ai/ideogram/requests/...`.
export const ALLOWED_MODEL_PREFIXES = [
  "fal-ai/nano-banana-pro",
  "fal-ai/bytedance",
  "fal-ai/ideogram",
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
