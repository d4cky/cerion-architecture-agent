import type { SupabaseClient } from "@supabase/supabase-js";

export const RENDERS_BUCKET = process.env.RENDERS_BUCKET ?? "renders";

export function renderPath(userId: string, projectId: string, versionId: string) {
  return `${userId}/${projectId}/${versionId}.png`;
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

  // The upload to Supabase Storage can also hit a transient network/DNS error
  // (e.g. getaddrinfo ENOTFOUND on a momentary blip). Retry before failing —
  // otherwise a render that already cost money is lost.
  let lastErr: unknown;
  for (let i = 0; i < 3; i++) {
    const { error } = await sb.storage
      .from(RENDERS_BUCKET)
      .upload(path, buf, { contentType: "image/png", upsert: true });
    if (!error) return path;
    lastErr = error;
    await new Promise((r) => setTimeout(r, 500 * (i + 1)));
  }
  throw lastErr;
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
