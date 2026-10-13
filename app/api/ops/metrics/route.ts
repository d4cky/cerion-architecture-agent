import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { errorsBlock, funnelBlock, rendersBlock, spendBlock, usersBlock } from "@/lib/ops/metrics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 10;

const NO_STORE = { "Cache-Control": "no-store" };

function authorized(header: string | null, token: string): boolean {
  const m = /^Bearer (.+)$/.exec(header ?? "");
  if (!m) return false;
  const a = Buffer.from(m[1]);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Read-only aggregated health numbers for the Ops bot. Disabled (404) unless OPS_METRICS_TOKEN is set. */
export async function GET(req: NextRequest) {
  const token = process.env.OPS_METRICS_TOKEN;
  if (!token) return new NextResponse(null, { status: 404, headers: NO_STORE });
  if (!authorized(req.headers.get("authorization"), token)) {
    return new NextResponse(null, { status: 401, headers: NO_STORE });
  }
  try {
    const sb = createServiceClient();
    const [users, funnel, renders, spend_usd, errors] = await Promise.all([
      usersBlock(sb),
      funnelBlock(sb),
      rendersBlock(sb),
      spendBlock(sb),
      errorsBlock(sb),
    ]);
    return NextResponse.json(
      {
        generated_at: new Date().toISOString(),
        deploy: { sha: process.env.VERCEL_GIT_COMMIT_SHA ?? null, env: process.env.VERCEL_ENV ?? null },
        users,
        funnel,
        renders,
        spend_usd,
        errors,
      },
      { headers: NO_STORE },
    );
  } catch (e) {
    console.error("[ops/metrics] query failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "metrics_unavailable" }, { status: 503, headers: NO_STORE });
  }
}
