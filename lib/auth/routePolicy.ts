// Who may see which route, decided in one pure function the middleware applies. Pure so the
// whole matrix (signed in/out × MFA pending × page/API × public/protected) is unit-tested.
import { AUTH_ENTRY_PATHS, DEFAULT_AFTER_AUTH, safeNextPath } from "@/lib/auth/flow";

/** App pages that need a session. (The (app) layout re-checks, this just redirects earlier with ?next=.) */
const PROTECTED_PAGE_PREFIXES = [
  "/dashboard",
  "/projects",
  "/account",
  "/batch",
  "/boards",
  "/collaborate",
  "/insights",
  "/styles",
  "/team",
  "/admin",
];

/** API routes callable without a user session (their own auth, or public by design). */
const PUBLIC_API_PREFIXES = ["/api/health", "/api/ping", "/api/share/", "/api/headless/", "/api/cron/", "/api/flags", "/api/contact"];

export type RouteDecision =
  | { action: "next" }
  | { action: "redirect"; to: string }
  | { action: "deny"; status: 401; error: "mfa_required" };

const matches = (path: string, prefix: string) => path === prefix || path.startsWith(prefix.endsWith("/") ? prefix : `${prefix}/`);

export function isProtectedPage(path: string): boolean {
  return PROTECTED_PAGE_PREFIXES.some((p) => matches(path, p));
}

export function isPublicApi(path: string): boolean {
  return PUBLIC_API_PREFIXES.some((p) => (p.endsWith("/") ? path.startsWith(p) : matches(path, p)));
}

export function decideRoute(input: {
  path: string;
  search: URLSearchParams;
  signedIn: boolean;
  /** Signed in with a password but a verified second factor is still owed (aal1 → aal2). */
  mfaPending: boolean;
}): RouteDecision {
  const { path, search, signedIn, mfaPending } = input;
  const isAuthEntry = (AUTH_ENTRY_PATHS as readonly string[]).includes(path);

  if (!signedIn) {
    if (isProtectedPage(path)) {
      const next = `${path}${search.toString() ? `?${search.toString()}` : ""}`;
      return { action: "redirect", to: `/login?next=${encodeURIComponent(next)}` };
    }
    return { action: "next" };
  }

  // Signed in, second factor still owed: only the login page (to finish MFA) and public routes.
  if (mfaPending) {
    if (path.startsWith("/api/")) {
      return isPublicApi(path) ? { action: "next" } : { action: "deny", status: 401, error: "mfa_required" };
    }
    if (path === "/login") return { action: "next" };
    if (isProtectedPage(path) || path === "/signup" || path === "/" || path === "/waitlist") {
      const next = isProtectedPage(path) ? path : DEFAULT_AFTER_AUTH;
      return { action: "redirect", to: `/login?mfa=1&next=${encodeURIComponent(next)}` };
    }
    return { action: "next" };
  }

  // Fully signed in: don't make them walk back through marketing or auth entry pages.
  if (isAuthEntry) return { action: "redirect", to: safeNextPath(search.get("next")) };
  if (path === "/" && search.get("view") !== "site") return { action: "redirect", to: DEFAULT_AFTER_AUTH };
  return { action: "next" };
}
