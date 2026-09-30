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
    const urlString = origin.startsWith("http") ? origin : `http://${origin}`;
    const { hostname } = new URL(urlString);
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
    
    // Always trust the browser's runtime URL if we are testing locally (e.g. port 3001)
    if (isLocalhostOrigin(runtime)) {
      return runtime;
    }

    // If we're on a remote domain (prod/preview) but configured is pointing to localhost,
    // trust the runtime so we don't break prod/preview just because .env leaked in.
    if (!configured || isLocalhostOrigin(configured)) {
      return runtime;
    }

    // Otherwise, we're on a remote domain and have a remote configured origin.
    // Return configured (e.g. prod URL) even if runtime is a preview URL, because
    // Supabase usually only allowlists the prod Site URL.
    return configured;
  }

  // Server (rare for auth callbacks — LoginForm is client-only): explicit prod URL wins.
  const vercel = vercelAppOrigin();
  if (vercel && !isLocalhostOrigin(vercel)) return vercel;
  if (configured) return configured;
  return "";
}

/**
 * Where Supabase sends the user back after an emailed link. `next` (validated again by the
 * callback) lands them where they were headed — e.g. the project that bounced them to log in, or
 * /update-password for a recovery link. Redirect URL allowlists match `${origin}/**`, so the
 * query string doesn't need its own entry.
 */
export function authCallbackUrl(next?: string): string {
  const origin = authAppOrigin();
  const base = origin ? `${origin}/auth/callback` : "/auth/callback";
  return next ? `${base}?next=${encodeURIComponent(next)}` : base;
}
