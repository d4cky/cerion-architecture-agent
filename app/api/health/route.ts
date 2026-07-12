import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic"; // never cache a health check

/**
 * Deploy health check. Verifies the runtime things a successful `next build` CANNOT: that the
 * native `sharp` binary actually loads in the serverless bundle, that R2 object storage is
 * configured, and that the database is reachable. The post-deploy smoke workflow hits this so a
 * green build that is runtime-broken (the class of bug where thumbnails silently failed to
 * generate) fails loudly instead of shipping unnoticed.
 *
 * Public + unauthenticated (the CI smoke runner has no session) and returns only booleans — no
 * secret values — consistent with the existing public /api/ping. 200 when healthy, 503 otherwise.
 */
export async function GET() {
  const checks: Record<string, boolean> = {};

  // sharp: importing it proves the platform-specific native binary shipped in the bundle. This is
  // exactly what silently failed on Vercel before sharp was made a direct + externalized dependency.
  try {
    const sharp = (await import("sharp")).default;
    checks.sharp = typeof sharp === "function";
  } catch {
    checks.sharp = false;
  }

  // R2: object storage the app writes renders/thumbnails to and serves from. Presence only.
  checks.r2 = Boolean(
    process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      (process.env.R2_ACCOUNT_ID || process.env.R2_ENDPOINT) &&
      process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL,
  );

  // Database reachability — a cheap HEAD count (no rows, RLS-agnostic via the service client).
  try {
    const sb = createServiceClient();
    const { error } = await sb.from("profiles").select("id", { count: "exact", head: true });
    checks.db = !error;
  } catch {
    checks.db = false;
  }

  const ok = Object.values(checks).every(Boolean);
  return NextResponse.json(
    { ok, sha: process.env.VERCEL_GIT_COMMIT_SHA ?? null, checks },
    { status: ok ? 200 : 503 },
  );
}
