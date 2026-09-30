import { describe, it, expect } from "vitest";
import { decideRoute } from "@/lib/auth/routePolicy";

const d = (path: string, opts: { q?: string; signedIn?: boolean; mfaPending?: boolean } = {}) =>
  decideRoute({
    path,
    search: new URLSearchParams(opts.q ?? ""),
    signedIn: opts.signedIn ?? false,
    mfaPending: opts.mfaPending ?? false,
  });

describe("signed out", () => {
  it("sees the landing page and the auth pages", () => {
    for (const p of ["/", "/login", "/signup", "/terms", "/share/abc"]) expect(d(p)).toEqual({ action: "next" });
  });

  it("is sent to log in from app pages, remembering where they were going", () => {
    expect(d("/projects/p1", { q: "v=3" })).toEqual({ action: "redirect", to: `/login?next=${encodeURIComponent("/projects/p1?v=3")}` });
    expect(d("/dashboard")).toEqual({ action: "redirect", to: "/login?next=%2Fdashboard" });
  });

  it("leaves API routes to answer 401 themselves", () => {
    expect(d("/api/spend")).toEqual({ action: "next" });
  });

  it("doesn't mistake a prefix for a match", () => {
    expect(d("/dashboards-are-public")).toEqual({ action: "next" });
  });
});

describe("signed in", () => {
  it("skips the marketing page and auth entry pages", () => {
    expect(d("/", { signedIn: true })).toEqual({ action: "redirect", to: "/dashboard" });
    expect(d("/login", { signedIn: true })).toEqual({ action: "redirect", to: "/dashboard" });
    expect(d("/signup", { signedIn: true })).toEqual({ action: "redirect", to: "/dashboard" });
  });

  it("honours a safe ?next= on the auth pages, and ignores a hostile one", () => {
    expect(d("/login", { signedIn: true, q: "next=/projects/p1" })).toEqual({ action: "redirect", to: "/projects/p1" });
    expect(d("/login", { signedIn: true, q: "next=//evil.com" })).toEqual({ action: "redirect", to: "/dashboard" });
  });

  it("can still open the landing page on purpose", () => {
    expect(d("/", { signedIn: true, q: "view=site" })).toEqual({ action: "next" });
  });

  it("reaches app pages and APIs", () => {
    expect(d("/projects/p1", { signedIn: true })).toEqual({ action: "next" });
    expect(d("/api/spend", { signedIn: true })).toEqual({ action: "next" });
  });
});

describe("signed in, second factor still owed", () => {
  const pending = { signedIn: true, mfaPending: true };

  it("can only finish MFA on the login page", () => {
    expect(d("/login", pending)).toEqual({ action: "next" });
  });

  it("is turned back from app pages (the old bypass: just navigate to /dashboard)", () => {
    expect(d("/dashboard", pending)).toEqual({ action: "redirect", to: "/login?mfa=1&next=%2Fdashboard" });
    expect(d("/account", pending)).toEqual({ action: "redirect", to: "/login?mfa=1&next=%2Faccount" });
    expect(d("/", pending)).toEqual({ action: "redirect", to: "/login?mfa=1&next=%2Fdashboard" });
  });

  it("gets 401 mfa_required from private APIs, but public ones still work", () => {
    expect(d("/api/fal", pending)).toEqual({ action: "deny", status: 401, error: "mfa_required" });
    expect(d("/api/health", pending)).toEqual({ action: "next" });
    expect(d("/api/share/tok", pending)).toEqual({ action: "next" });
  });
});
