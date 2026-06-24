/**
 * One-time migration: copy every object from the Supabase `renders` bucket into Cloudflare R2,
 * regenerating a thumbnail for any full render that is missing one. Object KEYS are preserved,
 * so render_versions.image_url / projects.source_image_url / profiles.avatar_url need no rewrite —
 * only the storage backend + serving base URL change.
 *
 * Run AFTER the R2 bucket exists and env is set, BEFORE pointing production at R2:
 *   npx tsx scripts/migrate-storage-to-r2.ts            # full run
 *   npx tsx scripts/migrate-storage-to-r2.ts --dry-run  # list only, no writes
 *
 * Required env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (source),
 *               R2_ACCOUNT_ID (or R2_ENDPOINT), R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET.
 * Idempotent: safe to re-run; objects are upserted.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { r2Put } from "@/lib/storage/r2";
import { makeThumb } from "@/lib/thumbnail";
import { thumbKeyFor, RENDER_CACHE_SECONDS } from "@/lib/storage";

const SOURCE_BUCKET = process.env.RENDERS_BUCKET ?? "renders";
const DRY = process.argv.includes("--dry-run");
const PAGE = 1000;

type SB = ReturnType<typeof createServiceClient>;

/** Recursively list every object key under a prefix (Supabase .list returns one level). */
async function listAll(sb: SB, prefix = ""): Promise<string[]> {
  const keys: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await sb.storage
      .from(SOURCE_BUCKET)
      .list(prefix, { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const entry of data) {
      const key = prefix ? `${prefix}/${entry.name}` : entry.name;
      // A folder entry has no id/metadata; recurse into it. A file has metadata.
      if (entry.id === null || entry.metadata === null) {
        keys.push(...(await listAll(sb, key)));
      } else {
        keys.push(key);
      }
    }
    if (data.length < PAGE) break;
  }
  return keys;
}

function contentTypeFor(key: string): string {
  const ext = key.toLowerCase().split(".").pop();
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  return "image/png";
}

async function main() {
  const sb = createServiceClient();
  console.log(`[migrate] listing ${SOURCE_BUCKET}…`);
  const keys = await listAll(sb);
  const fullRenders = keys.filter((k) => k.endsWith(".png") && !k.endsWith(".thumb.jpg"));
  const haveThumb = new Set(keys.filter((k) => k.endsWith(".thumb.jpg")));
  console.log(`[migrate] ${keys.length} objects (${fullRenders.length} full renders)${DRY ? " — DRY RUN" : ""}`);

  let copied = 0, thumbed = 0, failed = 0;
  for (const key of keys) {
    try {
      const { data, error } = await sb.storage.from(SOURCE_BUCKET).download(key);
      if (error || !data) throw error ?? new Error("no data");
      const buf = Buffer.from(await data.arrayBuffer());
      if (!DRY) await r2Put(key, buf, contentTypeFor(key), RENDER_CACHE_SECONDS);
      copied++;

      // Regenerate a missing thumbnail for a full render so grids never 404 post-migration.
      const thumbKey = thumbKeyFor(key);
      if (key.endsWith(".png") && !key.endsWith(".thumb.jpg") && !haveThumb.has(thumbKey)) {
        if (!DRY) {
          const thumb = await makeThumb(buf);
          await r2Put(thumbKey, thumb, "image/jpeg", RENDER_CACHE_SECONDS);
        }
        thumbed++;
      }
      if (copied % 50 === 0) console.log(`[migrate] ${copied}/${keys.length}…`);
    } catch (e) {
      failed++;
      console.error(`[migrate] FAILED ${key}: ${e instanceof Error ? e.message : e}`);
    }
  }
  console.log(`[migrate] done. copied=${copied} thumbsGenerated=${thumbed} failed=${failed}`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
