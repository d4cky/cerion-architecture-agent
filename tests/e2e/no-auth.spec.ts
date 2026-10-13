import { test, expect } from "@playwright/test";
import { PROTECTED_API_ROUTES } from "./helpers";

// Matrix cases runnable against prod with NO session. IDs from tests/TEST_CASES.md.

test.describe("A · auth & access (no session)", () => {
  test("A3: logged-out /dashboard redirects to /login", async ({ request, baseURL }) => {
    const res = await request.get(`${baseURL}/dashboard`, { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(new URL(res.headers()["location"], baseURL).pathname).toBe("/login");
  });

  test("A4/J1: every protected API route answers 401 unauthenticated", async ({ request, baseURL }) => {
    for (const r of PROTECTED_API_ROUTES) {
      const res =
        r.method === "GET"
          ? await request.get(`${baseURL}${r.path}`)
          : await request.post(`${baseURL}${r.path}`, { data: {} });
      expect(res.status(), `${r.method} ${r.path}`).toBe(401);
    }
  });

  test("A6: bogus /auth/callback code lands on /login?error=…, not a blank page", async ({
    request,
    baseURL,
  }) => {
    const res = await request.get(`${baseURL}/auth/callback?code=bogus-qa-probe`, {
      maxRedirects: 0,
    });
    expect(res.status()).toBe(307);
    const loc = new URL(res.headers()["location"], baseURL);
    expect(loc.pathname).toBe("/login");
    expect(loc.searchParams.get("error")).toBeTruthy();
  });
});

// Anon REST reads of member-scoped tables must return 200 + [] (RLS hides rows),
// never a 42501 permission error (regression for #49 / migration 0039).
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const HAS_REAL_SUPABASE =
  !!SUPABASE_URL && !!ANON_KEY && !SUPABASE_URL.includes("localhost") && ANON_KEY !== "ci-dummy";

test.describe("anon REST reads (no session)", () => {
  test.skip(!HAS_REAL_SUPABASE, "NEXT_PUBLIC_SUPABASE_URL / ANON_KEY not set to a real project");

  for (const table of ["projects", "render_versions"]) {
    test(`anon select on ${table} returns 200 + empty, not 42501`, async ({ request }) => {
      const res = await request.get(`${SUPABASE_URL}/rest/v1/${table}?select=id&limit=1`, {
        headers: { apikey: ANON_KEY!, Authorization: `Bearer ${ANON_KEY}` },
      });
      const body = await res.json();
      expect(res.status(), JSON.stringify(body)).toBe(200);
      expect(body).toEqual([]);
    });
  }
});

test.describe("static & redirects", () => {
  test("root redirects to /login when logged out", async ({ request, baseURL }) => {
    const res = await request.get(`${baseURL}/`, { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(new URL(res.headers()["location"], baseURL).pathname).toBe("/login");
  });

  test("/login renders the magic-link form", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Architect Loop" })).toBeVisible();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.getByRole("button", { name: /send magic link/i })).toBeVisible();
  });

  test("unknown route returns 404, not a crash", async ({ request, baseURL }) => {
    const res = await request.get(`${baseURL}/definitely-not-a-page-qa-xyz`, {
      maxRedirects: 0,
    });
    expect(res.status()).toBe(404);
  });
});
