// SERVER-ONLY Cloudflare R2 access (S3-compatible). Never import from a client component —
// it pulls the AWS SDK and reads the secret access key. Public *reads* don't go through here
// at all; they use the CDN URL builder in lib/storage.ts (publicUrl), which is client-safe.
import { S3Client, PutObjectCommand, DeleteObjectsCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const R2_BUCKET = process.env.R2_BUCKET ?? "renders";

/** Endpoint defaults to the account's S3 API host when R2_ENDPOINT isn't set explicitly. */
function endpoint(): string {
  if (process.env.R2_ENDPOINT) return process.env.R2_ENDPOINT;
  const account = process.env.R2_ACCOUNT_ID;
  if (!account) throw new Error("R2 not configured: set R2_ENDPOINT or R2_ACCOUNT_ID");
  return `https://${account}.r2.cloudflarestorage.com`;
}

let client: S3Client | null = null;
/** Lazy singleton — only constructed on first server-side use, so missing env never breaks import. */
export function r2Client(): S3Client {
  if (client) return client;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!accessKeyId || !secretAccessKey) {
    throw new Error("R2 not configured: set R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY");
  }
  client = new S3Client({
    region: "auto",
    endpoint: endpoint(),
    credentials: { accessKeyId, secretAccessKey },
  });
  return client;
}

/** Upload a buffer with a long, immutable cache window (objects are write-once, keyed by UUID). */
export async function r2Put(
  key: string,
  body: Buffer,
  contentType: string,
  cacheSeconds: number,
): Promise<string> {
  let lastErr: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      await r2Client().send(
        new PutObjectCommand({
          Bucket: R2_BUCKET,
          Key: key,
          Body: body,
          ContentType: contentType,
          CacheControl: `public, max-age=${cacheSeconds}, immutable`,
        }),
      );
      return key;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  throw lastErr;
}

/** Batch delete (best-effort). R2 caps a single DeleteObjects at 1000 keys; we chunk to be safe. */
export async function r2Delete(keys: string[]): Promise<void> {
  const unique = [...new Set(keys.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 1000) {
    const batch = unique.slice(i, i + 1000);
    await r2Client().send(
      new DeleteObjectsCommand({
        Bucket: R2_BUCKET,
        Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
      }),
    );
  }
}

/** List every object key under a prefix (paginated). Used to purge a user's objects on delete. */
export async function r2List(prefix: string): Promise<string[]> {
  const keys: string[] = [];
  let token: string | undefined;
  do {
    const res = await r2Client().send(
      new ListObjectsV2Command({ Bucket: R2_BUCKET, Prefix: prefix, ContinuationToken: token }),
    );
    for (const o of res.Contents ?? []) if (o.Key) keys.push(o.Key);
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return keys;
}

/** Keys under a prefix last written before `before` (paginated). Used by the nightly purge. */
export async function r2ListOlderThan(prefix: string, before: Date): Promise<string[]> {
  const keys: string[] = [];
  let token: string | undefined;
  do {
    const res = await r2Client().send(
      new ListObjectsV2Command({ Bucket: R2_BUCKET, Prefix: prefix, ContinuationToken: token }),
    );
    for (const o of res.Contents ?? []) if (o.Key && o.LastModified && o.LastModified < before) keys.push(o.Key);
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return keys;
}

/**
 * Presigned PUT URL so the browser uploads straight to R2 (keeps big files off the function).
 * The signature is in the query string; the secret key never leaves the server.
 */
export async function r2PresignPut(
  key: string,
  contentType: string,
  ttlSeconds = 300,
): Promise<string> {
  return getSignedUrl(
    r2Client(),
    new PutObjectCommand({ Bucket: R2_BUCKET, Key: key, ContentType: contentType }),
    { expiresIn: ttlSeconds },
  );
}
