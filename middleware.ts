import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { decideRoute } from "@/lib/auth/routePolicy";
import { isPhoneUserAgent } from "@/lib/device";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options?: object }[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options as Parameters<typeof response.cookies.set>[2]),
          );
        },
      },
    },
  );

  // Refresh the session so Server Components and route handlers see a valid user. With no auth
  // cookie (every first-time visitor to the landing page) this returns without a network call.
  const { data: { user } } = await supabase.auth.getUser();

  // MFA: a password sign-in sets the session at aal1 before the TOTP step. Without this check the
  // second factor was only enforced by the login form — navigating to /dashboard skipped it.
  // getAuthenticatorAssuranceLevel reads the session JWT locally (no network).
  let mfaPending = false;
  if (user) {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    mfaPending = !!aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2";
  }

  const { pathname, searchParams } = request.nextUrl;
  const phone = isPhoneUserAgent(request.headers.get("user-agent"));
  const decision = decideRoute({ path: pathname, search: searchParams, signedIn: !!user, mfaPending, phone });
  if (decision.action === "deny") {
    return NextResponse.json({ error: decision.error }, { status: decision.status });
  }
  if (decision.action === "rewrite") {
    const rewrite = NextResponse.rewrite(new URL(decision.to, request.url));
    response.cookies.getAll().forEach((c) => rewrite.cookies.set(c));
    return rewrite;
  }
  if (decision.action === "redirect") {
    const redirect = NextResponse.redirect(new URL(decision.to, request.url));
    // Carry any refreshed auth cookies onto the redirect.
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  // Admin gate: /admin/* pages are operator-only (profiles.tier='admin'). The matching API
  // route (/api/admin/*) self-gates too, but the page must never render for a non-admin.
  if (pathname.startsWith("/admin")) {
    if (!user) return NextResponse.redirect(new URL("/login", request.url));
    const { data: profile } = await supabase.from("profiles").select("tier").eq("id", user.id).maybeSingle();
    if ((profile as { tier?: string } | null)?.tier !== "admin") {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  }

  return response;
}

export const config = {
  // Skip /auth/* so the PKCE callback owns its own request/response cookies during
  // exchangeCodeForSession — the session-refresh getUser() here must not run on the
  // code-exchange request and risk rewriting auth cookies mid-exchange. Static assets (incl. the
  // landing page's images/models) skip it too.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|auth/|landing/|brand/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|glb|ktx2|woff2?)$).*)",
  ],
};
