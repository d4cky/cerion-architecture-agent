// A CDN (e.g. Cloudflare in front of R2) caches responses per edge node keyed off the full
// request URL. A node that cached a response before a CORS-policy fix (or any other transient
// origin hiccup) can keep serving that stale response long after the origin itself is correct —
// independent of retries against the *same* URL, since the CDN never re-checks origin state.
// Appending a unique query param makes a retry a fresh cache key, forcing that edge node to go
// back to origin and pick up the current (correct) response.
export function retryUrl(url: string, attempt: number): string {
  if (attempt <= 0) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}cb=${attempt}`;
}

/** Exponential-ish backoff in ms for the Nth retry (1-indexed). */
export function retryDelayMs(attempt: number): number {
  return 300 * attempt;
}
