import { describe, it, expect, vi, beforeEach } from "vitest";

const state = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  tier: "admin" as string | null,
}));

// Chainable query stub: every method returns the same object; awaiting it (or calling
// maybeSingle) resolves to the configured result.
function chain(result: unknown) {
  const p: Record<string, unknown> = {
    select: () => p,
    eq: () => p,
    gte: () => p,
    maybeSingle: async () => result,
    then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej),
  };
  return p;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from: (t: string) => chain(t === "profiles" ? { data: state.tier ? { tier: state.tier } : null } : { data: [] }),
  }),
}));

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({ from: () => chain({ data: [] }) }),
}));

import { GET } from "@/app/api/admin/usage/route";

beforeEach(() => {
  state.user = { id: "u1" };
  state.tier = "admin";
});

describe("GET /api/admin/usage (admin gating)", () => {
  it("401 when unauthenticated", async () => {
    state.user = null;
    expect((await GET()).status).toBe(401);
  });

  it("403 for a non-admin (trial) user", async () => {
    state.tier = "trial";
    expect((await GET()).status).toBe(403);
  });

  it("403 when the profile has no tier", async () => {
    state.tier = null;
    expect((await GET()).status).toBe(403);
  });

  it("200 with the usage payload for an admin", async () => {
    state.tier = "admin";
    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toHaveProperty("today");
    expect(json).toHaveProperty("last30");
  });
});
