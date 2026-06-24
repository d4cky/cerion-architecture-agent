import { test, expect } from "@playwright/test";
import { jwtRolesIn } from "./helpers";

// M3/M4: no server secret may reach the client bundle.
// Two layers:
//  1. Always: every JWT embedded in any served chunk must be the public anon key
//     (role "anon"), never "service_role".
//  2. When local secret values are available (developer machine with .env), assert
//     the literal FAL_KEY / GEMINI_API_KEY / service-role values are absent too.
//     (CI without secrets still gets layer 1.)

async function collectChunkSources(page: import("@playwright/test").Page): Promise<string> {
  const seen = new Map<string, string>();
  page.on("response", async (res) => {
    const url = res.url();
    if (url.includes("/_next/static/") && url.endsWith(".js") && !seen.has(url)) {
      seen.set(url, await res.text().catch(() => ""));
    }
  });
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.goto("/", { waitUntil: "networkidle" }).catch(() => {});
  return [...seen.values()].join("\n");
}

test("M3/M4: served client chunks contain no service-role JWT or secret values", async ({ page }) => {
  const bundle = await collectChunkSources(page);
  expect(bundle.length, "should have downloaded at least one chunk").toBeGreaterThan(10_000);

  // Layer 1 — any embedded Supabase JWT must be the anon key.
  const roles = jwtRolesIn(bundle);
  expect(roles.filter((r) => r === "service_role"), "service_role JWT found in client bundle").toHaveLength(0);

  // Layer 2 — literal secret values, when this machine has them.
  const clean = (v?: string) => v?.replace(/\s+#.*$/, "").trim();
  for (const [name, value] of Object.entries({
    FAL_KEY: clean(process.env.FAL_KEY),
    GEMINI_API_KEY: clean(process.env.GEMINI_API_KEY),
    SUPABASE_SERVICE_ROLE_KEY: clean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    R2_SECRET_ACCESS_KEY: clean(process.env.R2_SECRET_ACCESS_KEY),
    R2_ACCESS_KEY_ID: clean(process.env.R2_ACCESS_KEY_ID),
  })) {
    if (!value || value.length < 16) continue;
    expect(bundle.includes(value), `${name} value leaked into client bundle`).toBe(false);
  }
});
