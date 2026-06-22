/**
 * One-time backfill: generate the small companion thumbnail for every render saved before
 * thumbnails existed, so grids/timelines/cards serve tiny previews instead of full-res images
 * (the Supabase egress fix). Idempotent — skips renders that already have a thumbnail.
 *
 *   cp .env.example .env   # needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
 *   npx tsx scripts/backfill-thumbnails.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { RENDERS_BUCKET, thumbKeyFor } from "@/lib/storage";
import { makeThumb } from "@/lib/thumbnail";

const CONCURRENCY = 4;

async function main() {
  const sb = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );

  const { data, error } = await sb
    .from("render_versions")
    .select("image_url")
    .not("image_url", "is", null);
  if (error) throw error;

  const paths = [...new Set((data ?? []).map((r) => r.image_url as string))];
  console.log(`Found ${paths.length} render paths.`);

  let made = 0, skipped = 0, failed = 0;
  for (let i = 0; i < paths.length; i += CONCURRENCY) {
    await Promise.all(
      paths.slice(i, i + CONCURRENCY).map(async (path) => {
        const thumbKey = thumbKeyFor(path);
        try {
          // Skip if the thumbnail already exists.
          const { data: existing } = await sb.storage.from(RENDERS_BUCKET).createSignedUrl(thumbKey, 60);
          if (existing?.signedUrl) {
            const head = await fetch(existing.signedUrl, { method: "HEAD" });
            if (head.ok) { skipped++; return; }
          }
          const { data: signed } = await sb.storage.from(RENDERS_BUCKET).createSignedUrl(path, 120);
          if (!signed?.signedUrl) { failed++; return; }
          const res = await fetch(signed.signedUrl);
          if (!res.ok) { failed++; return; }
          const buf = Buffer.from(await res.arrayBuffer());
          const thumb = await makeThumb(buf);
          const { error: upErr } = await sb.storage
            .from(RENDERS_BUCKET)
            .upload(thumbKey, thumb, { contentType: "image/jpeg", upsert: true, cacheControl: String(7 * 24 * 3600) });
          if (upErr) { failed++; return; }
          made++;
        } catch {
          failed++;
        }
      }),
    );
    process.stdout.write(`\r  made=${made} skipped=${skipped} failed=${failed} (${Math.min(i + CONCURRENCY, paths.length)}/${paths.length})`);
  }
  console.log(`\nDone. Generated ${made}, skipped ${skipped}, failed ${failed}.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
