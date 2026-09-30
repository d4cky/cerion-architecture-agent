/**
 * Guards every image URL the server is handed by a browser — to persist as a version, or to pass
 * to a model as a source, reference or mask. Only our own CDN qualifies: renders, uploads and
 * masks all live there, so anything else (internal IPs, metadata endpoints, arbitrary hosts, an
 * upstream's own storage) is rejected. That closes SSRF on the persist path and keeps the engine
 * from being used to fetch the open web.
 */
export function isOwnAssetUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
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
