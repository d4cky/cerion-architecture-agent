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
export function authAppOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  if (typeof window !== "undefined") return window.location.origin;
  return "";
}

export function authCallbackUrl(): string {
  const origin = authAppOrigin();
  return origin ? `${origin}/auth/callback` : "/auth/callback";
}
