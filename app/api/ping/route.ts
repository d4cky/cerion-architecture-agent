import { NextResponse } from "next/server";
import { MODEL_SPECS } from "@/lib/engine/models/registry";

// Pure JSON keep-alive with no Node-only deps — run on the Edge for minimal cold start.
export const runtime = "edge";

// Trivial keep-alive endpoint hit by the Vercel daily cron.
// Also exposes the build and the model keys so you can confirm production matches main.
export async function GET() {
  return NextResponse.json({
    ok: true,
    ts: Date.now(),
    sha: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    models: MODEL_SPECS.filter((m) => m.status !== "retired").map((m) => m.id),
  });
}
