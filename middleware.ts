import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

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

  // Refresh the session so Server Components and route handlers see a valid user.
  const { data: { user } } = await supabase.auth.getUser();

  // Admin gate: /admin/* pages are operator-only (profiles.tier='admin'). The matching API
  // route (/api/admin/*) self-gates too, but the page must never render for a non-admin.
  if (request.nextUrl.pathname.startsWith("/admin")) {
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
  // code-exchange request and risk rewriting auth cookies mid-exchange.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|auth/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
