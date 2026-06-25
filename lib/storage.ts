// CLIENT-SAFE storage helpers: object-key derivation + public CDN URL building. No secrets,
// no AWS SDK, no Supabase client — this module is imported by client components, so the actual
// R2 writes live in server-only modules (lib/storage/r2.ts, lib/thumbnail.ts).
//
// Objects live in Cloudflare R2 behind a public CDN domain (NEXT_PUBLIC_R2_PUBLIC_BASE_URL).
// Keys are UUID-pathed (`<userId>/<projectId>/<versionId>.png`) so the URLs are effectively
// unguessable; serving is public + CDN-cached, which is what drives egress to ~zero.

/** Object key for a render. Stored verbatim in render_versions.image_url. */
export function renderPath(userId: string, projectId: string, versionId: string) {
  return `${userId}/${projectId}/${versionId}.png`;
}

// Long, immutable cache window — objects are write-once, so the CDN can cache forever.
export const RENDER_CACHE_SECONDS = 365 * 24 * 3600;

/** Derive the thumbnail object key for a render key (`a/b/c.png` → `a/b/c.thumb.jpg`). */
export function thumbKeyFor(path: string): string {
  return path.replace(/\.[a-z0-9]+$/i, "") + ".thumb.jpg";
}

/** Public CDN base for the R2 bucket (e.g. https://cdn.example.com). Public, so NEXT_PUBLIC_. */
export function publicBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL ?? "").replace(/\/+$/, "");
}

/** Build the public, CDN-cached URL for a stored object key. */
export function publicUrl(key: string): string {
  if (!key) return "";
  // Keys are already path-safe (UUID segments); encode each segment defensively.
  const encoded = key.split("/").map(encodeURIComponent).join("/");
  const base = publicBaseUrl();
  return base ? `${base}/${encoded}` : `/${encoded}`;
}

export interface RenderUrls {
  url: string;
  /** Thumbnail URL (grids/timelines). Always derivable; the backfill guarantees the object exists. */
  thumbUrl: string;
}

/** Public URLs for a render key: the full image + its companion thumbnail. */
export function renderUrls(key: string): RenderUrls {
  return { url: publicUrl(key), thumbUrl: publicUrl(thumbKeyFor(key)) };
}

/** Map many render keys → their public URLs (replaces the old batch-signing round-trip). */
export function renderUrlsMap(keys: string[]): Map<string, RenderUrls> {
  const out = new Map<string, RenderUrls>();
  for (const k of new Set(keys.filter(Boolean))) out.set(k, renderUrls(k));
  return out;
}

// Server-side helper kept here because it's pure fetch (no secrets) and shared by the persist
// path. Retries a transient network hiccup that would otherwise surface as "Couldn't save".
export async function fetchWithRetry(url: string, attempts = 2, delayMs = 400): Promise<Response> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
      lastErr = new Error(`fetch failed ${res.status}`);
    } catch (e) {
      lastErr = e;
    }
    if (i < attempts - 1 && delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
  }
  throw new Error(`persistFromUrl: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`);
}
