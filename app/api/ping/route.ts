import { NextResponse } from "next/server";
import { ALLOWED_MODEL_PREFIXES } from "@/lib/fal/proxyAllowlist";

// Trivial keep-alive endpoint hit by the Vercel daily cron.
// Also exposes build + allowlist info so you can confirm production matches main.
export async function GET() {
  return NextResponse.json({
    ok: true,
    ts: Date.now(),
    sha: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    models: [...ALLOWED_MODEL_PREFIXES],
  });
}
