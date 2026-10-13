import { describe, it, expect, vi, afterEach } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
vi.mock("@/lib/ops/metrics", () => ({
  usersBlock: async () => ({ total: 3, approved: 2, pending_approval: 1, new_24h: 1, new_7d: 2 }),
  funnelBlock: async () => ({ signed_up: 3, approved: 2 }),
  rendersBlock: async () => ({
    last_24h: 1, last_7d: 4, by_source_7d: { revise: 1, board: 1, compare: 1, final: 1 },
    qc_scored_7d: 3, qc_pass_7d: 2, qc_unscored_7d: 1,
  }),
  spendBlock: async () => ({ last_24h: 0.5, last_7d: 2, daily_cap_global: 10 }),
  errorsBlock: async () => ({ last_1h: 0, last_24h: 1, top_24h: [{ route: "/api/qc", code: "503", count: 1 }] }),
}));

import { GET } from "@/app/api/ops/metrics/route";

const req = (auth?: string) =>
  new Request("http://x/api/ops/metrics", { headers: auth ? { authorization: auth } : {} }) as unknown as NextRequest;

function keysDeep(v: unknown, out: string[] = []): string[] {
  if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      out.push(k);
      keysDeep(x, out);
    }
  }
  return out;
}

describe("GET /api/ops/metrics", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("404 when OPS_METRICS_TOKEN is unset", async () => {
    vi.stubEnv("OPS_METRICS_TOKEN", "");
    expect((await GET(req("Bearer anything"))).status).toBe(404);
  });

  it("401 without a token or with a wrong one", async () => {
    vi.stubEnv("OPS_METRICS_TOKEN", "s3cret-token");
    expect((await GET(req())).status).toBe(401);
    expect((await GET(req("Bearer wrong"))).status).toBe(401);
    expect((await GET(req("Bearer s3cret-tokeX"))).status).toBe(401);
  });

  it("200 with the right token, no-store, and no sensitive keys", async () => {
    vi.stubEnv("OPS_METRICS_TOKEN", "s3cret-token");
    const res = await GET(req("Bearer s3cret-token"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.users.total).toBe(3);
    const keys = keysDeep(body).map((k) => k.toLowerCase());
    for (const bad of ["email", "token", "user_id", "prompt", "password"]) expect(keys).not.toContain(bad);
  });
});
