// SERVER-ONLY render persistence + thumbnail generation. Lives outside lib/storage.ts because
// that module is client-imported and neither `sharp` (native) nor the R2/AWS SDK can be bundled
// to the client. All writes go to Cloudflare R2 (lib/storage/r2.ts).
import { thumbKeyFor, fetchWithRetry, RENDER_CACHE_SECONDS } from "./storage";
import { r2Put } from "./storage/r2";

const THUMB_MAX_PX = 512;

/** Downscale an image buffer to a small JPEG thumbnail (longest edge ≤ 512px). */
export async function makeThumb(buf: Buffer): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  return sharp(buf)
    .rotate()
    .resize(THUMB_MAX_PX, THUMB_MAX_PX, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 72 })
    .toBuffer();
}

/** Persist a full image from a (short-lived engine output) URL to R2. Returns the stored key. */
export async function persistFromUrl(key: string, url: string): Promise<string> {
  const res = await fetchWithRetry(url);
  const buf = Buffer.from(await res.arrayBuffer());
  return r2Put(key, buf, "image/png", RENDER_CACHE_SECONDS);
}

/**
 * Persist a render from a (short-lived engine output) URL: store the full image AND a companion thumbnail.
 * The thumbnail is best-effort — a failure there must never lose the already-paid-for render, and
 * grids fall back to the full image when a thumb is missing.
 */
export async function persistRenderWithThumb(key: string, url: string): Promise<string> {
  const res = await fetchWithRetry(url);
  const buf = Buffer.from(await res.arrayBuffer());
  await r2Put(key, buf, "image/png", RENDER_CACHE_SECONDS);
  try {
    const thumb = await makeThumb(buf);
    await r2Put(thumbKeyFor(key), thumb, "image/jpeg", RENDER_CACHE_SECONDS);
  } catch (e) {
    // Best-effort: keep the already-paid-for full render (grids fall back to it). But log —
    // a silent swallow here is exactly what hid `sharp` failing to load on deployment.
    console.error("[thumbnail] generation failed, keeping full render:", key, e instanceof Error ? e.message : e);
  }
  return key;
}
