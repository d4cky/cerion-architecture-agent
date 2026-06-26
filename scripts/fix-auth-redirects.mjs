#!/usr/bin/env node
/**
 * Point Supabase Auth at architect-loop (NOT cerion-hub).
 *
 * cerion-hub and architect-loop share one Supabase project. If the Auth "Site URL"
 * is set to cerion-hub.vercel.app, magic-link sign-in sends users to the hub's
 * password gate instead of the product app.
 *
 * Usage:
 *   SUPABASE_ACCESS_TOKEN=sbp_... node scripts/fix-auth-redirects.mjs
 *
 * Create a personal access token at https://supabase.com/dashboard/account/tokens
 */
const PROJECT_REF = "jyxgrhdnladvhlxqzmlr";
const APP_ORIGIN = "https://architect-loop.vercel.app";

const token = process.env.SUPABASE_ACCESS_TOKEN?.trim();
if (!token) {
  console.error(
    "Missing SUPABASE_ACCESS_TOKEN.\n" +
      "Create one at https://supabase.com/dashboard/account/tokens then re-run:\n" +
      "  SUPABASE_ACCESS_TOKEN=sbp_... node scripts/fix-auth-redirects.mjs",
  );
  process.exit(1);
}

const body = {
  site_url: APP_ORIGIN,
  uri_allow_list: [
    `${APP_ORIGIN}/**`,
    "http://localhost:3000/**",
    "http://localhost:3001/**",
  ].join(","),
};

const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT_REF}/config/auth`, {
  method: "PATCH",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify(body),
});

const text = await res.text();
if (!res.ok) {
  console.error(`Supabase API ${res.status}:`, text);
  process.exit(1);
}

console.log("Auth redirect config updated:");
console.log(JSON.stringify(body, null, 2));
console.log("\nResponse:", text);
