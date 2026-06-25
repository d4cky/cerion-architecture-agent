/**
 * Configure the R2 bucket's CORS policy so the browser can PUT directly to presigned URLs.
 * Idempotent (PutBucketCors replaces the whole policy). Run once after creating the bucket:
 *
 *   R2_ACCOUNT_ID=… R2_BUCKET=… R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=… \
 *     npx tsx scripts/setup-r2-cors.ts
 *
 * Origins default to localhost + *.vercel.app; override with R2_CORS_ORIGINS (comma-separated).
 */
import { PutBucketCorsCommand, GetBucketCorsCommand } from "@aws-sdk/client-s3";
import { r2Client, R2_BUCKET } from "@/lib/storage/r2";

const origins = (process.env.R2_CORS_ORIGINS ??
  "http://localhost:3000,https://architect-loop.vercel.app,https://*.vercel.app")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

async function main() {
  const client = r2Client();
  await client.send(
    new PutBucketCorsCommand({
      Bucket: R2_BUCKET,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: origins,
            // PUT for presigned uploads; GET/HEAD for any XHR reads. img tags don't need CORS.
            AllowedMethods: ["GET", "PUT", "HEAD"],
            AllowedHeaders: ["*"],
            ExposeHeaders: ["ETag"],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    }),
  );
  console.log(`[cors] applied to bucket "${R2_BUCKET}" for origins:`, origins);

  const { CORSRules } = await client.send(new GetBucketCorsCommand({ Bucket: R2_BUCKET }));
  console.log("[cors] current policy:", JSON.stringify(CORSRules, null, 2));
}

main().catch((e) => {
  console.error("[cors] failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
