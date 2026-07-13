import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

// Route-level tests for the fal proxy — the server chokepoint where every generation is
// authenticated, rate-limited, allowlisted, cap-checked and booked to the spend ledger.
// Real logic stays real (proxyAllowlist, evaluateSpend, canUseApp); only I/O is mocked.

const state = vi.hoisted(() => ({
  user: null as { id: string; email?: string; email_confirmed_at?: string } | null,
  rateLimitOk: true,
  userSpent: 0,
  globalSpent: 0,
  capInputs: { tier: "trial", profileCap: null as number | null, approved: true },
  ledger: [] as unknown[],
  events: [] as { type: string }[],
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
  }),
}));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
vi.mock("@/lib/ratelimit", () => ({ consumeRateLimit: async () => state.rateLimitOk }));
vi.mock("@/lib/spend", () => ({
  sumLedgerTodayUsd: async (_sb: unknown, userId?: string) => (userId ? state.userSpent : state.globalSpent),
  recordLedgerSpend: async (_sb: unknown, entry: unknown) => {
    state.ledger.push(entry);
  },
}));
vi.mock("@/lib/usage/enforce", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/usage/enforce")>()),
  readUserCapInputs: async () => state.capInputs,
}));
vi.mock("@/lib/events", () => ({
  logEvent: async (_sb: unknown, e: { type: string }) => {
    state.events.push(e);
  },
}));
vi.mock("@/lib/engine/adapters", () => ({ estimateCostForFalTarget: () => 0.05 }));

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

beforeEach(() => {
  state.user = { ...verifiedUser };
  state.rateLimitOk = true;
  state.userSpent = 0;
  state.globalSpent = 0;
  state.capInputs = { tier: "trial", profileCap: null, approved: true };
  state.ledger = [];
  state.events = [];
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ request_id: "r1" }), { status: 200 })));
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

  it("403 not_approved for an unapproved trial user", async () => {
    state.capInputs = { tier: "trial", profileCap: null, approved: false };
    const res = await POST(req("POST", ALLOWED_TARGET));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("not_approved");
  });

  it("402 with a spend_rejected event once the user cap is exhausted", async () => {
    state.userSpent = 999999; // exceeds any tier cap regardless of env
    const res = await POST(req("POST", ALLOWED_TARGET));
    expect(res.status).toBe(402);
    expect(state.events.map((e) => e.type)).toContain("spend_rejected");
    expect(state.ledger).toHaveLength(0); // nothing booked on a rejection
  });

  it("403 resolution_exceeded for a final-quality request on the draft tier", async () => {
    const res = await POST(req("POST", ALLOWED_TARGET, { resolution: "4K" }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("resolution_exceeded");
  });
});

describe("fal proxy forwarding + authoritative spend", () => {
  it("forwards an allowed POST and books the estimated cost to the ledger exactly once", async () => {
    const res = await POST(req("POST", ALLOWED_TARGET, { prompt: "hi" }));
    expect(res.status).toBe(200);
    expect(state.ledger).toHaveLength(1);
    expect(state.ledger[0]).toMatchObject({ userId: "u1", kind: "fal", costUsd: 0.05 });
  });

  it("GET status polls skip rate limiting, cap checks and spend booking", async () => {
    state.rateLimitOk = false; // would 429 a POST
    state.userSpent = 999999; // would 402 a POST
    const res = await GET(req("GET", `${ALLOWED_TARGET}/requests/r1/status`));
    expect(res.status).toBe(200);
    expect(state.ledger).toHaveLength(0);
  });

  it("books no spend but logs generate_failed when fal rejects the call", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("boom", { status: 500 })));
    const res = await POST(req("POST", ALLOWED_TARGET, { prompt: "hi" }));
    expect(res.status).toBe(500);
    expect(state.ledger).toHaveLength(0);
    expect(state.events.map((e) => e.type)).toContain("generate_failed");
  });

  it("books no spend for a REST plumbing POST (storage upload), only for model targets", async () => {
    const res = await POST(req("POST", "https://rest.fal.ai/storage/upload/initiate", {}));
    expect(res.status).toBe(200);
    expect(state.ledger).toHaveLength(0);
  });
});
