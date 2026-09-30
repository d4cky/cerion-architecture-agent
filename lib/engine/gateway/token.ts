import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import type { ProviderName } from "../providers/types";

/**
 * Job tokens: what the browser holds while a render runs, instead of the provider's request id,
 * endpoint and URLs. AES-256-GCM sealed, so a token is opaque (nothing about where the job runs
 * can be read out of it) and tamper-proof (a forged or edited token fails to open), and bound to
 * the user who started the job. Stateless — no table, no lookup per poll.
 */
export interface JobClaims {
  /** User the job belongs to; a token only opens for them. */
  u: string;
  /** Neutral model key (or pipeline step) the job runs. */
  k: string;
  p: ProviderName;
  /** Provider endpoint and request id. */
  e: string;
  r: string;
  /** Issued at, ms since epoch. */
  t: number;
}

const VERSION = 1;
/** Long enough for the slowest 4K enhance to finish and be collected; short enough to go stale. */
export const JOB_TOKEN_TTL_MS = 6 * 60 * 60 * 1000;

let cachedKey: Buffer | null = null;

/**
 * 32-byte sealing key. `ENGINE_JOB_SECRET` when set; otherwise derived (HKDF) from the Supabase
 * service key, which every deployment already holds server-side, so the gateway works without a
 * new secret and rotating either one invalidates outstanding tokens (at worst a running render
 * has to be restarted).
 */
function sealingKey(): Buffer {
  if (cachedKey) return cachedKey;
  const secret = process.env.ENGINE_JOB_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("engine gateway: set ENGINE_JOB_SECRET (or SUPABASE_SERVICE_ROLE_KEY)");
  const salt = createHash("sha256").update("cerion.engine.job").digest();
  cachedKey = Buffer.from(hkdfSync("sha256", secret, salt, "job-token-v1", 32));
  return cachedKey;
}

/** For tests that swap the secret between cases. */
export function resetSealingKeyForTests() {
  cachedKey = null;
}

export function sealJob(claims: JobClaims): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", sealingKey(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(claims), "utf8"), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), body]).toString("base64url");
}

/**
 * The claims inside a token, or null when it is malformed, forged, for another user or expired.
 * Every failure looks the same to the caller (and so to the browser): unknown job.
 */
export function openJob(token: string, userId: string, now = Date.now()): JobClaims | null {
  if (!token || token.length > 2048 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  const raw = Buffer.from(token, "base64url");
  if (raw.length < 1 + 12 + 16 + 2 || raw[0] !== VERSION) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", sealingKey(), raw.subarray(1, 13));
    decipher.setAuthTag(raw.subarray(13, 29));
    const json = Buffer.concat([decipher.update(raw.subarray(29)), decipher.final()]).toString("utf8");
    const claims = JSON.parse(json) as JobClaims;
    if (claims.u !== userId) return null;
    if (typeof claims.t !== "number" || now - claims.t > JOB_TOKEN_TTL_MS || claims.t - now > 60_000) return null;
    return claims;
  } catch {
    return null;
  }
}
