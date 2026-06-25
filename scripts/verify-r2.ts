/**
 * Smoke-test R2 wiring: write a tiny object with the S3 creds, fetch it back through the public
 * CDN URL, confirm the bytes match, then delete it. Proves write + public serve end-to-end.
 *
 *   R2_ACCOUNT_ID=… R2_BUCKET=… R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=… \
 *     NEXT_PUBLIC_R2_PUBLIC_BASE_URL=… npx tsx scripts/verify-r2.ts
 */
import { r2Put, r2Delete } from "@/lib/storage/r2";
import { publicUrl } from "@/lib/storage";

async function main() {
  const key = `_healthcheck/${Date.now()}.txt`;
  const body = `r2-ok-${Math.random().toString(36).slice(2)}`;

  console.log(`[verify] PUT ${key} …`);
  await r2Put(key, Buffer.from(body), "text/plain", 60);

  const url = publicUrl(key);
  console.log(`[verify] GET ${url} …`);
  const res = await fetch(url);
  const text = await res.text();

  const ok = res.ok && text === body;
  console.log(`[verify] status=${res.status} match=${text === body}`);

  await r2Delete([key]).catch(() => {});
  if (!ok) {
    console.error("[verify] FAILED — write succeeded but public URL did not serve the object.");
    console.error("         Check NEXT_PUBLIC_R2_PUBLIC_BASE_URL and that the public dev URL is enabled.");
    process.exit(1);
  }
  console.log("[verify] OK — write + public serve both work. (Browser uploads still need CORS.)");
}

main().catch((e) => {
  console.error("[verify] error:", e instanceof Error ? e.message : e);
  process.exit(1);
});
