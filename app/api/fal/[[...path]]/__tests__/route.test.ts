import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

// Route-level tests for the fal proxy — the server chokepoint where every generation is
// authenticated, rate-limited, allowlisted, approval-checked and reserved against the cap.
// Real logic stays real (proxyAllowlist, canUseApp); the ledger is an in-memory fake with the
// same admission rule as spend_reserve (0030), which is itself tested against Postgres.

const state = vi.hoisted(() => ({
  user: null as { id: string; email?: string; email_confirmed_at?: string } | null,
  rateLimitOk: true,
  cap: 0.5 as number | null,
  access: { tier: "trial", profileCap: null as number | null, approved: true },
  ledger: [] as { id: string; costUsd: number; released: boolean; requestId?: string | null }[],
  events: [] as { type: string; payload?: Record<string, unknown> }[],
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
  }),
}));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
vi.mock("@/lib/ratelimit", () => ({ consumeRateLimit: async () => state.rateLimitOk }));
vi.mock("@/lib/usage/enforce", () => ({ readUserCapInputs: async () => state.access }));
vi.mock("@/lib/usage/ledger", () => {
  const spent = () => state.ledger.filter((r) => !r.released).reduce((s, r) => s + r.costUsd, 0);
  return {
    reserveSpend: async (_sb: unknown, r: { costUsd: number }) => {
      const s = spent();
      const cap = state.cap;
      const resetsAt = "2026-10-01T00:00:00.000Z";
      if (cap !== null && (s >= cap || s + r.costUsd > cap + 1e-9)) {
        return { ok: false, reason: "spend_cap_exceeded_per_user", spentUsd: s, capUsd: cap, costUsd: r.costUsd, resetsAt };
      }
      const id = `res-${state.ledger.length + 1}`;
      state.ledger.push({ id, costUsd: r.costUsd, released: false });
      return { ok: true, id, spentUsd: s + r.costUsd, capUsd: cap, costUsd: r.costUsd, resetsAt };
    },
    releaseSpend: async (_sb: unknown, id: string) => {
      const row = state.ledger.find((r) => r.id === id);
      if (row) row.released = true;
    },
    settleSpend: async (_sb: unknown, id: string, s: { requestId?: string | null }) => {
      const row = state.ledger.find((r) => r.id === id);
      if (row) row.requestId = s.requestId ?? null;
    },
  };
});
vi.mock("@/lib/events", () => ({
  logEvent: async (_sb: unknown, e: { type: string; payload?: Record<string, unknown> }) => {
    state.events.push(e);
  },
}));
vi.mock("@/lib/engine/adapters", () => ({ estimateCostForFalTarget: () => 0.15 }));

import { POST, GET } from "@/app/api/fal/[[...path]]/route";

const ALLOWED_TARGET = "https://queue.fal.run/fal-ai/nano-banana-pro";
const verifiedUser = { id: "u1", email: "u@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" };

function req(method: string, target: string | null, body?: unknown) {
  return new NextRequest("http://localhost/api/fal", {
    method,
    headers: target ? { "x-fal-target-url": target } : {},
    body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
  });
}

const active = () => state.ledger.filter((r) => !r.released);

beforeEach(() => {
  state.user = { ...verifiedUser };
  state.rateLimitOk = true;
  state.cap = 0.5;
  state.access = { tier: "trial", profileCap: null, approved: true };
  state.ledger = [];
  state.events = [];
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ request_id: "fal-req-1" }), { status: 200 })));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fal proxy guards (in order)", () => {
  it("401 when unauthenticated", async () => {
    state.user = null;
    expect((await POST(req("POST", ALLOWED_TARGET))).status).toBe(401);
  });

  it("403 email_not_verified for a POST from an unconfirmed account", async () => {
    state.user = { id: "u1", email: "u@example.com" }; // no email_confirmed_at
    const res = await POST(req("POST", ALLOWED_TARGET));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("email_not_verified");
  });

  it("429 when rate limited (POST only)", async () => {
    state.rateLimitOk = false;
    expect((await POST(req("POST", ALLOWED_TARGET))).status).toBe(429);
  });

  it("403 forbidden_target for a non-allowlisted URL and for a missing header", async () => {
    expect((await POST(req("POST", "https://evil.example.com/fal-ai/nano-banana-pro"))).status).toBe(403);
    expect((await POST(req("POST", null))).status).toBe(403);
  });

  it("403 not_approved for an unapproved trial user, before any money moves", async () => {
    state.access = { tier: "trial", profileCap: null, approved: false };
    const res = await POST(req("POST", ALLOWED_TARGET));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("not_approved");
    expect(state.ledger).toHaveLength(0);
  });

  it("403 resolution_exceeded is decided before a reservation is taken", async () => {
    const res = await POST(req("POST", ALLOWED_TARGET, { resolution: "4K" }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("resolution_exceeded");
    expect(state.ledger).toHaveLength(0);
  });
});

describe("fal proxy reservations", () => {
  it("reserves the model's cost, forwards, and attaches fal's request id", async () => {
    const res = await POST(req("POST", ALLOWED_TARGET, { prompt: "hi" }));
    expect(res.status).toBe(200);
    expect(active()).toHaveLength(1);
    expect(active()[0]).toMatchObject({ costUsd: 0.15, requestId: "fal-req-1" });
  });

  it("402 with the refusal details (and a spend_rejected event) once the next render won't fit", async () => {
    state.cap = 0.2;
    await POST(req("POST", ALLOWED_TARGET));
    const res = await POST(req("POST", ALLOWED_TARGET)); // 0.15 + 0.15 > 0.2
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({
      error: "spend_cap_exceeded_per_user",
      spent: 0.15,
      cap: 0.2,
      cost: 0.15,
      resetsAt: "2026-10-01T00:00:00.000Z",
    });
    expect(state.events.map((e) => e.type)).toContain("spend_rejected");
    expect(active()).toHaveLength(1);
  });

  it("a Compare-style burst of parallel submits never books past the cap", async () => {
    state.cap = 0.5;
    const results = await Promise.all(Array.from({ length: 6 }, () => POST(req("POST", ALLOWED_TARGET))));
    expect(results.filter((r) => r.status === 200)).toHaveLength(3);
    expect(results.filter((r) => r.status === 402)).toHaveLength(3);
    expect(active().reduce((s, r) => s + r.costUsd, 0)).toBeCloseTo(0.45);
  });

  it("releases the reservation and logs generate_failed when fal rejects the submit", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("boom", { status: 500 })));
    const res = await POST(req("POST", ALLOWED_TARGET, { prompt: "hi" }));
    expect(res.status).toBe(500);
    expect(state.ledger).toHaveLength(1);
    expect(active()).toHaveLength(0);
    expect(state.events.map((e) => e.type)).toContain("generate_failed");
  });

  it("releases the reservation on a network failure to fal and answers 502", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("fetch failed");
    }));
    const res = await POST(req("POST", ALLOWED_TARGET, { prompt: "hi" }));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("upstream_unreachable");
    expect(active()).toHaveLength(0);
  });

  it("GET status polls skip rate limiting and reservations entirely", async () => {
    state.rateLimitOk = false; // would 429 a POST
    state.cap = 0; // would 402 a POST
    const res = await GET(req("GET", `${ALLOWED_TARGET}/requests/r1/status`));
    expect(res.status).toBe(200);
    expect(state.ledger).toHaveLength(0);
  });

  it("REST plumbing (storage upload) reserves nothing, even with no budget left", async () => {
    state.cap = 0;
    const res = await POST(req("POST", "https://rest.fal.ai/storage/upload/initiate", {}));
    expect(res.status).toBe(200);
    expect(state.ledger).toHaveLength(0);
  });

  it("an uncapped (admin) user is admitted without limit", async () => {
    state.cap = null;
    for (let i = 0; i < 10; i++) expect((await POST(req("POST", ALLOWED_TARGET))).status).toBe(200);
    expect(active()).toHaveLength(10);
  });
});
