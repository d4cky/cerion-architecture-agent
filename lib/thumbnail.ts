// Server-only thumbnail generation. Lives OUTSIDE lib/storage.ts because that module is imported
// by client components and `sharp` (native, pulls node:* deps) cannot be bundled to the client.
// Only server routes and the backfill script import this file, so sharp stays server-side.
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  RENDERS_BUCKET,
  thumbKeyFor,
  fetchWithRetry,
  uploadRenderBuffer,
  RENDER_CACHE_SECONDS,
} from "./storage";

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

/**
 * Persist a render from an (ephemeral fal) URL: store the full image AND a companion thumbnail.
 * The thumbnail is best-effort — a failure there must never lose the already-paid-for render, and
 * grids fall back to the full image when a thumb is missing.
 */
export async function persistRenderWithThumb(
  sb: SupabaseClient,
  path: string,
  url: string,
): Promise<string> {
  const res = await fetchWithRetry(url);
  const buf = Buffer.from(await res.arrayBuffer());
  await uploadRenderBuffer(sb, path, buf);
  try {
    const thumb = await makeThumb(buf);
    await sb.storage
      .from(RENDERS_BUCKET)
      .upload(thumbKeyFor(path), thumb, {
        contentType: "image/jpeg",
        upsert: true,
        cacheControl: String(RENDER_CACHE_SECONDS),
      });
  } catch {
    /* keep the full render; grids fall back to it */
  }
  return path;
}
