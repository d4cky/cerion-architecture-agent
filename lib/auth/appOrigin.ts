/**
 * Canonical origin for Supabase auth redirects (magic link / email confirm).
 *
 * Must match Supabase → Authentication → URL Configuration:
 *   - Site URL = this origin (architect-loop prod, NOT cerion-hub)
 *   - Redirect URLs includes `${origin}/**`
 *
 * cerion-hub shares the same Supabase project for operator CRUD only; it must never
 * be the auth Site URL or users will land on the hub password gate after sign-in.
 */

function stripTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function isLocalhostOrigin(origin: string): boolean {
  try {
    const { hostname } = new URL(origin);
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  } catch {
    return false;
  }
}

/** NEXT_PUBLIC_APP_URL is baked into the client bundle at build time — can be stale localhost. */
function configuredAppOrigin(): string {
  return stripTrailingSlash(process.env.NEXT_PUBLIC_APP_URL ?? "");
}

/** Vercel injects the deployment host at runtime (server only). */
function vercelAppOrigin(): string {
  const host = process.env.VERCEL_URL?.trim();
  if (!host) return "";
  return stripTrailingSlash(host.startsWith("http") ? host : `https://${host}`);
}

export function authAppOrigin(): string {
  const configured = configuredAppOrigin();

  // Browser: always prefer the tab the user is actually on. Prevents magic links from
  // pointing at localhost when NEXT_PUBLIC_APP_URL was wrong at build time or empty.
  if (typeof window !== "undefined") {
    const runtime = window.location.origin;
    if (!configured || (isLocalhostOrigin(configured) && !isLocalhostOrigin(runtime))) {
      return runtime;
    }
    return configured;
  }

  // Server (rare for auth callbacks — LoginForm is client-only): explicit prod URL wins.
  const vercel = vercelAppOrigin();
  if (vercel && !isLocalhostOrigin(vercel)) return vercel;
  if (configured) return configured;
  return "";
}

export function authCallbackUrl(): string {
  const origin = authAppOrigin();
  return origin ? `${origin}/auth/callback` : "/auth/callback";
}
