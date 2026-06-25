/**
 * Guards against SSRF when the server is asked to fetch + persist an image URL supplied by
 * the client (e.g. /api/versions). Two host families are safe to fetch server-side:
 *   1. fal output/storage hosts (fal.media + regional subdomains, fal.run, fal.ai) — generated assets.
 *   2. our own R2 public CDN host (NEXT_PUBLIC_R2_PUBLIC_BASE_URL) — objects the user just uploaded
 *      via the editor / direct-upload flow, which legitimately get persisted as a version.
 * Everything else (internal IPs, metadata endpoints, arbitrary hosts) is rejected.
 */
export function isFalAssetUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  if (/(^|\.)fal\.(media|run|ai)$/i.test(u.hostname)) return true;
  return isPublicCdnHost(u.hostname);
}

/** True when the hostname matches our configured R2 public CDN domain. */
export function isPublicCdnHost(hostname: string): boolean {
  const base = process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL;
  if (!base) return false;
  try {
    return new URL(base).hostname.toLowerCase() === hostname.toLowerCase();
  } catch {
    return false;
  }
}
