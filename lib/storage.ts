import type { SupabaseClient } from "@supabase/supabase-js";

export const RENDERS_BUCKET = process.env.RENDERS_BUCKET ?? "renders";

export function renderPath(userId: string, projectId: string, versionId: string) {
  return `${userId}/${projectId}/${versionId}.png`;
}

// Egress control: every full render gets a small companion thumbnail (see lib/thumbnail.ts —
// kept out of THIS module because storage.ts is imported by client components and sharp can't be
// bundled to the client). Grids/timelines/cards serve the thumb; only the active viewport +
// download fetch the full image. This is the difference between ~5 GB and ~hundreds of GB of
// Storage egress at scale.
export const RENDER_CACHE_SECONDS = 7 * 24 * 3600;

/** Derive the thumbnail object key for a render path (`a/b/c.png` → `a/b/c.thumb.jpg`). */
export function thumbKeyFor(path: string): string {
  return path.replace(/\.[a-z0-9]+$/i, "") + ".thumb.jpg";
}

/** Upload a buffer to the renders bucket with retries + a long cache window. Client-safe. */
export async function uploadRenderBuffer(
  sb: SupabaseClient,
  path: string,
  buf: Buffer,
  contentType = "image/png",
) {
  let lastErr: unknown;
  for (let i = 0; i < 3; i++) {
    const { error } = await sb.storage
      .from(RENDERS_BUCKET)
      .upload(path, buf, { contentType, upsert: true, cacheControl: String(RENDER_CACHE_SECONDS) });
    if (!error) return path;
    lastErr = error;
    await new Promise((r) => setTimeout(r, 500 * (i + 1)));
  }
  throw lastErr;
}

// Server-side: download an ephemeral fal image and store it permanently. One image,
// a few seconds — comfortably inside the Hobby function limit. The fetch is retried once
// because a single transient hiccup here surfaces as "Couldn't save this version" even
// though the render succeeded.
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

export async function persistFromUrl(sb: SupabaseClient, path: string, url: string) {
  const res = await fetchWithRetry(url);
  const buf = Buffer.from(await res.arrayBuffer());
  // Full image only. Render persists that should ALSO get a thumbnail use
  // persistRenderWithThumb (lib/thumbnail.ts) — sharp can't live in this client-imported module.
  return uploadRenderBuffer(sb, path, buf);
}

export async function signDownload(sb: SupabaseClient, path: string, ttlSeconds = 7 * 24 * 3600) {
  const { data, error } = await sb.storage.from(RENDERS_BUCKET).createSignedUrl(path, ttlSeconds);
  if (error) throw error;
  return data.signedUrl;
}

/**
 * Sign many paths in ONE Storage round-trip. Far faster and more robust than N
 * createSignedUrl calls (which can pile up and time out with a 504). Returns a
 * path -> signedUrl map; paths that fail to sign are simply omitted.
 */
export async function signDownloads(
  sb: SupabaseClient,
  paths: string[],
  ttlSeconds = 7 * 24 * 3600,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  let pending = [...new Set(paths)];
  if (pending.length === 0) return out;

  // Retry the signing call (and any individually-failed paths) through a transient 504.
  for (let attempt = 0; attempt < 3 && pending.length > 0; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 400 * attempt));
    const { data } = await sb.storage.from(RENDERS_BUCKET).createSignedUrls(pending, ttlSeconds);
    if (data) {
      for (const row of data) {
        if (row.signedUrl && row.path) out.set(row.path, row.signedUrl);
      }
    }
    pending = pending.filter((p) => !out.has(p));
  }
  return out;
}

export interface SignedRender {
  url: string;
  /** Thumbnail URL; absent for legacy renders saved before thumbnails existed (falls back to url). */
  thumbUrl?: string;
}

/**
 * Sign full renders AND their thumbnails in a single round-trip. Returns a map keyed by the FULL
 * render path. Use this anywhere images are listed so the client can serve thumbnails in grids and
 * reserve the full image for the active viewport.
 */
export async function signRenders(
  sb: SupabaseClient,
  paths: string[],
  ttlSeconds = 7 * 24 * 3600,
): Promise<Map<string, SignedRender>> {
  const full = [...new Set(paths.filter(Boolean))];
  if (full.length === 0) return new Map();
  const thumbs = full.map(thumbKeyFor);
  const signed = await signDownloads(sb, [...full, ...thumbs], ttlSeconds);
  const out = new Map<string, SignedRender>();
  for (const p of full) {
    const url = signed.get(p);
    if (url) out.set(p, { url, thumbUrl: signed.get(thumbKeyFor(p)) });
  }
  return out;
}
