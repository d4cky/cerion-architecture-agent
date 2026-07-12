/**
 * Backfill missing render thumbnails in Cloudflare R2.
 *
 * Renders created before `sharp` was wired up for deployment have a full `<key>.png` in R2 but no
 * companion `<key>.thumb.jpg`, so grids/timelines 404 on the thumbnail. This regenerates the
 * missing thumbnails from the full images that are already stored — no re-render, no fal spend.
 *
 *   npx tsx scripts/backfill-thumbnails.ts            # generate missing thumbnails
 *   npx tsx scripts/backfill-thumbnails.ts --dry-run  # report what's missing, write nothing
 *
 * Runs a bounded worker pool (BACKFILL_CONCURRENCY, default 12) because the work is almost all
 * network wait (download full image → encode → upload thumb); the pool caps in-flight sockets and
 * memory, and sharp is pinned to one thread per encode so N parallel encodes don't oversubscribe
 * the CPU.
 *
 * Required env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (list renders),
 *               NEXT_PUBLIC_R2_PUBLIC_BASE_URL (public read of the full image),
 *               R2_ACCOUNT_ID (or R2_ENDPOINT), R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET.
 * Idempotent: only renders whose thumbnail is actually absent are processed; safe to re-run.
 */
import sharp from "sharp";
import { createServiceClient } from "@/lib/supabase/service";
import { r2List, r2Put } from "@/lib/storage/r2";
import { makeThumb } from "@/lib/thumbnail";
import { thumbKeyFor, publicUrl, fetchWithRetry, RENDER_CACHE_SECONDS } from "@/lib/storage";

const DRY = process.argv.includes("--dry-run");
const PAGE = 1000;
const CONCURRENCY = Math.max(1, Number(process.env.BACKFILL_CONCURRENCY ?? 12));

type SB = ReturnType<typeof createServiceClient>;

/** Every render key (render_versions.image_url) — the authoritative set of "real" renders. */
async function listRenderKeys(sb: SB): Promise<string[]> {
  const keys: string[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb
      .from("render_versions")
      .select("image_url")
      .not("image_url", "is", null)
      .range(from, from + PAGE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const r of data as { image_url: string | null }[]) if (r.image_url) keys.push(r.image_url);
    if (data.length < PAGE) break;
  }
  return [...new Set(keys)];
}

async function main() {
  const sb = createServiceClient();

  console.log("[backfill-thumbs] listing renders + existing thumbnails…");
  const [renderKeys, r2Keys] = await Promise.all([listRenderKeys(sb), r2List("")]);
  const haveThumb = new Set(r2Keys.filter((k) => k.endsWith(".thumb.jpg")));
  const missing = renderKeys.filter((k) => !haveThumb.has(thumbKeyFor(k)));

  console.log(
    `[backfill-thumbs] ${renderKeys.length} renders, ${missing.length} missing a thumbnail${DRY ? " — DRY RUN" : ""}`,
  );

  if (DRY || missing.length === 0) {
    console.log("[backfill-thumbs] nothing written.");
    return;
  }

  // Our worker pool provides the parallelism; keep each sharp encode single-threaded so N parallel
  // encodes don't spawn N×cores libvips threads and thrash the CPU.
  sharp.concurrency(1);

  const started = Date.now();
  let cursor = 0;
  let done = 0;
  let failed = 0;

  async function regenerate(key: string): Promise<void> {
    // Reads are public via the CDN — no R2 GET credentials needed to fetch the full image.
    const res = await fetchWithRetry(publicUrl(key));
    const buf = Buffer.from(await res.arrayBuffer());
    const thumb = await makeThumb(buf);
    await r2Put(thumbKeyFor(key), thumb, "image/jpeg", RENDER_CACHE_SECONDS);
  }

  // Bounded worker pool: each worker pulls the next index off a shared cursor until the list is
  // drained, so at most CONCURRENCY downloads/encodes/uploads are ever in flight.
  async function worker(): Promise<void> {
    for (let i = cursor++; i < missing.length; i = cursor++) {
      try {
        await regenerate(missing[i]);
        done++;
      } catch (e) {
        failed++;
        console.error(`[backfill-thumbs] FAILED ${missing[i]}: ${e instanceof Error ? e.message : e}`);
      }
      const processed = done + failed;
      if (processed % 50 === 0) console.log(`[backfill-thumbs] ${processed}/${missing.length}…`);
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, missing.length) }, worker));

  const secs = ((Date.now() - started) / 1000).toFixed(1);
  console.log(
    `[backfill-thumbs] done in ${secs}s (concurrency ${CONCURRENCY}). generated=${done} failed=${failed}`,
  );
  if (failed > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
