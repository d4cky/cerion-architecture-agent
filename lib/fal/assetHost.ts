/**
 * Guards against SSRF when the server is asked to fetch + persist a "fal image URL"
 * supplied by the client (e.g. /api/versions). fal serves generated assets from its
 * own media/run domains over https; anything else (internal IPs, metadata endpoints,
 * arbitrary hosts) must be rejected before we fetch it server-side.
 */
export function isFalAssetUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  // fal output/storage hosts: fal.media (+ regional subdomains like v3.fal.media),
  // fal.run, fal.ai. Match the apex or any subdomain, nothing else.
  return /(^|\.)fal\.(media|run|ai)$/i.test(u.hostname);
}
