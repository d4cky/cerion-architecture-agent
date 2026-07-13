import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// Route-level tests for the headless (CAD plugin) render path: token auth, ownership,
// spend cap, engine failure handling, persistence and authoritative ledger booking.
// Real logic stays real (headlessRenderSchema validation, evaluateSpend); I/O is mocked.

const state = vi.hoisted(() => ({
  auth: null as { userId: string } | null,
  rateLimitOk: true,
  project: null as { id: string; user_id: string; deleted_at: string | null } | null,
  userSpent: 0,
  capInputs: { tier: "trial", profileCap: null as number | null, approved: true },
  orchestrateResult: null as unknown,
  insertError: null as { message: string } | null,
  inserted: [] as unknown[],
  ledger: [] as unknown[],
  persistCalls: [] as string[],
}));

// Table-aware chainable stub: every builder method returns the chain; terminal calls
// resolve to the configured per-table result.
function makeServiceClient() {
  const table = (name: string) => {
    const chain: Record<string, unknown> = {};
    const self = () => chain;
    for (const m of ["select", "eq", "not", "is", "in", "order", "limit", "gte"]) chain[m] = self;
    chain.insert = (row: unknown) => {
      state.inserted.push(row);
      return chain;
    };
    chain.maybeSingle = async () =>
      name === "projects" ? { data: state.project } : { data: null };
    chain.single = async () =>
      state.insertError ? { data: null, error: state.insertError } : { data: { id: "v1" }, error: null };
    return chain;
  };
  return { from: table };
}

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => makeServiceClient() }));
vi.mock("@/lib/headless/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/headless/auth")>()),
  verifyApiToken: async () => state.auth,
}));
vi.mock("@/lib/ratelimit", () => ({ consumeRateLimit: async () => state.rateLimitOk }));
vi.mock("@/lib/spend", () => ({
  sumLedgerTodayUsd: async (_sb: unknown, userId?: string) => (userId ? state.userSpent : 0),
  recordLedgerSpend: async (_sb: unknown, entry: unknown) => {
    state.ledger.push(entry);
  },
}));
vi.mock("@/lib/usage/enforce", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/usage/enforce")>()),
  readUserCapInputs: async () => state.capInputs,
}));
vi.mock("@/lib/events", () => ({ logEvent: async () => {} }));
vi.mock("@/lib/engine/orchestrator", () => ({ orchestrate: async () => state.orchestrateResult }));
vi.mock("@/lib/falClient", () => ({ fal: { storage: { upload: async () => "https://v3.fal.media/files/x.png" } } }));
vi.mock("@/lib/thumbnail", () => ({
  persistRenderWithThumb: async (key: string) => {
    state.persistCalls.push(key);
    return key;
  },
}));

import { POST } from "@/app/api/headless/render/route";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const validBody = {
  projectId: PROJECT_ID,
  instruction: "make the facade timber",
  sourceImageB64: "aGVsbG8=",
};
const winner = {
  winner: { imageUrl: "https://v3.fal.media/files/out.png", modelId: "fal-ai/nano-banana-pro", qc: { score: 8 } },
  totalCostUsd: 0.12,
  passedThreshold: true,
  failures: [],
};

function req(body: unknown) {
  return new NextRequest("http://localhost/api/headless/render", {
    method: "POST",
    headers: { authorization: "Bearer cer_test_token" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  state.auth = { userId: "u1" };
  state.rateLimitOk = true;
  state.project = { id: PROJECT_ID, user_id: "u1", deleted_at: null };
  state.userSpent = 0;
  state.capInputs = { tier: "trial", profileCap: null, approved: true };
  state.orchestrateResult = winner;
  state.insertError = null;
  state.inserted = [];
  state.ledger = [];
  state.persistCalls = [];
});

describe("POST /api/headless/render guards", () => {
  it("401 for an invalid token", async () => {
    state.auth = null;
    expect((await POST(req(validBody))).status).toBe(401);
  });

  it("429 when rate limited", async () => {
    state.rateLimitOk = false;
    expect((await POST(req(validBody))).status).toBe(429);
  });

  it("400 for a body failing the real schema (missing source image)", async () => {
    const res = await POST(req({ projectId: PROJECT_ID, instruction: "x" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_request");
  });

  it("403 when the project belongs to another user", async () => {
    state.project = { id: PROJECT_ID, user_id: "someone-else", deleted_at: null };
    expect((await POST(req(validBody))).status).toBe(403);
  });

  it("403 when the project is trashed", async () => {
    state.project = { id: PROJECT_ID, user_id: "u1", deleted_at: "2026-07-01T00:00:00Z" };
    expect((await POST(req(validBody))).status).toBe(403);
  });

  it("402 once the daily cap is exhausted — before any engine spend", async () => {
    state.userSpent = 999999;
    const res = await POST(req(validBody));
    expect(res.status).toBe(402);
    expect(state.persistCalls).toHaveLength(0);
    expect(state.ledger).toHaveLength(0);
  });
});

describe("POST /api/headless/render outcomes", () => {
  it("502 render_failed when the engine produces no winner", async () => {
    state.orchestrateResult = { winner: null, failures: ["model timeout"] };
    const res = await POST(req(validBody));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("render_failed");
  });

  it("500 save_failed when the version insert errors (after persisting the image)", async () => {
    state.insertError = { message: "constraint violation" };
    const res = await POST(req(validBody));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("save_failed");
  });

  it("persists, records the version and books the engine cost to the ledger on success", async () => {
    const res = await POST(req(validBody));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.versionId).toBeTruthy();
    expect(json.qcScore).toBe(8);
    expect(json.costUsd).toBe(0.12);

    expect(state.persistCalls).toHaveLength(1);
    expect(state.persistCalls[0]).toContain(`u1/${PROJECT_ID}/`);
    expect(state.inserted[0]).toMatchObject({ project_id: PROJECT_ID, status: "ready", cost_usd: 0.12 });
    expect(state.ledger).toHaveLength(1);
    expect(state.ledger[0]).toMatchObject({ userId: "u1", kind: "fal", costUsd: 0.12, target: "headless" });
  });
});
