import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// Route-level tests for the headless (CAD plugin) render path: token auth, ownership, approval,
// worst-case reservation, engine failure handling, persistence and settlement to actual cost.
// Real logic stays real (headlessRenderSchema validation, canUseApp); I/O is mocked, and the
// ledger is an in-memory fake with spend_reserve's admission rule (tested against Postgres).

const state = vi.hoisted(() => ({
  auth: null as { userId: string } | null,
  rateLimitOk: true,
  project: null as { id: string; user_id: string; deleted_at: string | null } | null,
  cap: 5 as number | null,
  capInputs: { tier: "trial", profileCap: null as number | null, approved: true },
  orchestrateThrows: false,
  orchestrateResult: null as unknown,
  insertError: null as { message: string } | null,
  inserted: [] as unknown[],
  ledger: [] as { id: string; costUsd: number; released: boolean }[],
  persistCalls: [] as string[],
  uploadFails: false,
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
vi.mock("@/lib/usage/enforce", () => ({ readUserCapInputs: async () => state.capInputs }));
vi.mock("@/lib/usage/ledger", () => {
  const spent = () => state.ledger.filter((r) => !r.released).reduce((s, r) => s + r.costUsd, 0);
  return {
    reserveSpend: async (_sb: unknown, r: { costUsd: number }) => {
      const s = spent();
      const resetsAt = "2026-10-01T00:00:00.000Z";
      if (state.cap !== null && (s >= state.cap || s + r.costUsd > state.cap)) {
        return { ok: false, reason: "spend_cap_exceeded_per_user", spentUsd: s, capUsd: state.cap, costUsd: r.costUsd, resetsAt };
      }
      const id = `res-${state.ledger.length + 1}`;
      state.ledger.push({ id, costUsd: r.costUsd, released: false });
      return { ok: true, id, spentUsd: s + r.costUsd, capUsd: state.cap, costUsd: r.costUsd, resetsAt };
    },
    releaseSpend: async (_sb: unknown, id: string) => {
      const row = state.ledger.find((r) => r.id === id);
      if (row) row.released = true;
    },
    settleSpend: async (_sb: unknown, id: string, s: { costUsd?: number }) => {
      const row = state.ledger.find((r) => r.id === id);
      if (row && s.costUsd !== undefined) row.costUsd = s.costUsd;
    },
  };
});
vi.mock("@/lib/events", () => ({ logEvent: async () => {} }));
vi.mock("@/lib/engine/orchestrator", () => ({
  orchestrate: async () => {
    if (state.orchestrateThrows) throw new Error("engine exploded");
    return state.orchestrateResult;
  },
  worstCaseCostUsd: () => 0.3,
}));
vi.mock("@/lib/engine/serverAdapters", () => ({ serverAdapters: () => [] }));
vi.mock("@/lib/storage/r2", () => ({
  r2Put: async (key: string) => {
    if (state.uploadFails) throw new Error("storage down");
    return key;
  },
}));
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
  winner: { imageUrl: "https://upstream.example.net/files/out.png", modelId: "nano-banana-pro", qc: { score: 8 } },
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
  state.cap = 5;
  state.capInputs = { tier: "trial", profileCap: null, approved: true };
  state.orchestrateThrows = false;
  state.uploadFails = false;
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

  it("403 not_approved once access is revoked — an API token doesn't outlive the waitlist", async () => {
    state.capInputs = { tier: "trial", profileCap: null, approved: false };
    const res = await POST(req(validBody));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("not_approved");
    expect(state.ledger).toHaveLength(0);
  });

  it("402 when the worst case doesn't fit — before any upload or engine spend", async () => {
    state.cap = 0.2; // worst case is 0.3
    const res = await POST(req(validBody));
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ error: "spend_cap_exceeded_per_user", cost: 0.3, cap: 0.2 });
    expect(state.persistCalls).toHaveLength(0);
    expect(state.ledger).toHaveLength(0);
  });
});

describe("POST /api/headless/render outcomes", () => {
  it("502 render_failed when the engine produces no winner — settled to what it actually spent", async () => {
    state.orchestrateResult = { winner: null, failures: ["model timeout"], totalCostUsd: 0 };
    const res = await POST(req(validBody));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("render_failed");
    expect(state.ledger).toHaveLength(1);
    expect(state.ledger[0].costUsd).toBe(0);
  });

  it("releases the reservation when the engine throws", async () => {
    state.orchestrateThrows = true;
    const res = await POST(req(validBody));
    expect(res.status).toBe(502);
    expect(state.ledger[0].released).toBe(true);
  });

  it("releases the reservation when the viewport upload fails, without echoing the cause", async () => {
    state.uploadFails = true;
    const res = await POST(req(validBody));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "upload_failed" });
    expect(state.ledger[0].released).toBe(true);
  });

  it("500 save_failed when the version insert errors (after persisting the image)", async () => {
    state.insertError = { message: "constraint violation" };
    const res = await POST(req(validBody));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("save_failed");
  });

  it("persists, records the version and settles the reservation to the engine's actual cost", async () => {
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
    expect(state.ledger[0]).toMatchObject({ costUsd: 0.12, released: false });
  });
});
