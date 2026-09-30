import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { friendlyAuthError, safeNextPath } from "@/lib/auth/flow";

// Magic-link callback: exchange ?code= for a session and write auth cookies on the redirect.
//
// PKCE note: the code verifier is a cookie written by the browser client at
// link-request time (sb-<ref>-auth-token-code-verifier). It is read back here by
// the server client bound to THIS request's cookies. The exchange therefore only
// succeeds when the user lands on the SAME origin that requested the link — which
// requires the Supabase Auth "Redirect URLs" allowlist + "Site URL" to match the
// app origin (localhost AND prod). A mismatch makes Supabase redirect to a
// different origin where the verifier cookie does not exist, surfacing as
// "PKCE code verifier not found in storage". See DEPLOY.md §1.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // safeNextPath, not startsWith("/"): `next=//evil.com` passes that check and is an open redirect.
  const next = safeNextPath(searchParams.get("next"));

  if (!code) {
    // Supabase sends expired/used links back with ?error=…&error_description=… instead of a code.
    const described = searchParams.get("error_description");
    const msg = described ? friendlyAuthError(described, "magic") : "missing_code";
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(msg)}`, origin));
  }

  const redirectTo = new URL(next, origin);
  const response = NextResponse.redirect(redirectTo);

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options?: object }[]) {
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options as Parameters<typeof response.cookies.set>[2]);
          });
        },
      },
    },
  );

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    // The verifier cookie was absent on this origin — almost always a redirect-URL
    // / origin-mismatch config issue, not a transient failure. Give an actionable
    // message instead of leaking the raw SDK string.
    const verifierMissing = /code verifier/i.test(error.message);
    const msg = verifierMissing
      ? "Sign-in link could not be verified on this device. Open the link in the same browser " +
        "you requested it from, and make sure this site's URL is listed under Supabase " +
        "Authentication → Redirect URLs."
      : error.message;
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(msg)}`, origin));
  }

  return response;
}
