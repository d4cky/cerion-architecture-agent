// Server-only by construction: node:crypto can't bundle to the client. Not marked with the
// "server-only" package so the pure helpers (hash/generate/bearer) stay unit-testable.
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export const API_TOKEN_PREFIX = "cer_";

/** SHA-256 hex of a plaintext token. Pure — exported for testing. */
export function hashApiToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

/** Mint a new token: returns the plaintext (shown once), its hash, and a display prefix. */
export function generateApiToken(): { raw: string; hash: string; prefix: string } {
  const raw = API_TOKEN_PREFIX + randomBytes(24).toString("base64url");
  return { raw, hash: hashApiToken(raw), prefix: raw.slice(0, 12) };
}

/** Extract a bearer token from an Authorization header. */
export function bearerFromHeader(header: string | null): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  return m ? m[1].trim() : null;
}

/**
 * Verify a plaintext API token against the store. Uses the service-role client because the
 * caller has no session. Rejects revoked tokens. Touches last_used_at (best-effort) and returns
 * the owning user id, or null when the token is missing/invalid/revoked.
 */
export async function verifyApiToken(
  serviceClient: SupabaseClient,
  raw: string | null,
): Promise<{ userId: string; tokenId: string } | null> {
  if (!raw || !raw.startsWith(API_TOKEN_PREFIX)) return null;
  const hash = hashApiToken(raw);
  const { data } = await serviceClient
    .from("api_tokens")
    .select("id, user_id, revoked_at")
    .eq("token_hash", hash)
    .maybeSingle();
  if (!data || data.revoked_at) return null;
  await serviceClient.from("api_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", data.id);
  return { userId: data.user_id, tokenId: data.id };
}
