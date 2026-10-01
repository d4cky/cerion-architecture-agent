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
  /** Serve another page at the same URL (the phone landing at "/"). */
  | { action: "rewrite"; to: string }
  | { action: "deny"; status: 401; error: "mfa_required" };

/**
 * Phones get a light landing page at "/" and a notice instead of signing in, signing up or the
 * studio (lib/device.ts decides what a phone is; tablets and computers get the full site). Share
 * links, the waitlist page, legal pages and the APIs stay reachable: a client reviewing a render
 * on their phone, or someone confirming their email there, isn't turned away.
 */
export const PHONE_LANDING = "/m";
export const PHONE_NOTICE = "/mobile";
const PHONE_BLOCKED_PAGES = [...AUTH_ENTRY_PATHS, "/update-password"];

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
  /** The request comes from a phone (lib/device.ts). */
  phone?: boolean;
}): RouteDecision {
  const { path, search, signedIn, mfaPending, phone = false } = input;
  const isAuthEntry = (AUTH_ENTRY_PATHS as readonly string[]).includes(path);

  if (phone && !path.startsWith("/api/")) {
    if (path === "/") return { action: "rewrite", to: PHONE_LANDING };
    if (PHONE_BLOCKED_PAGES.includes(path) || isProtectedPage(path)) {
      return { action: "redirect", to: `${PHONE_NOTICE}?from=${encodeURIComponent(path)}` };
    }
  }
  // The phone landing is served at "/", never at its own address on a bigger screen.
  if (!phone && path === PHONE_LANDING) return { action: "redirect", to: "/" };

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
