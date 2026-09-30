import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

// Route-level tests for the engine gateway — the server chokepoint where every browser-started
// generation is authenticated, rate-limited, approval-checked and reserved against the cap, and
// the only place a provider is named. Real logic stays real (validation, catalog, tokens,
// canUseApp, the refusal body); the ledger is an in-memory fake with spend_reserve_credits' admission
// rule (0036), and the provider is a fake behind the same interface the real one implements.

process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL = "https://cdn.example.com";
process.env.ENGINE_JOB_SECRET = "test-secret";

const state = vi.hoisted(() => ({
  user: null as { id: string; email?: string; email_confirmed_at?: string } | null,
  rateLimitOk: true,
  limit: 50 as number | null, // credits: three 15-credit renders fit, a fourth doesn't
  access: { tier: "trial", profileCap: null as number | null, approved: true },
  ledger: [] as { id: string; costUsd: number; credits: number; released: boolean; requestId?: string | null; model?: string | null }[],
  events: [] as { type: string; payload?: Record<string, unknown> }[],
  submits: [] as { endpoint: string; input: Record<string, unknown> }[],
  submitError: null as Error | null,
  jobState: { state: "queued", position: 3 } as Record<string, unknown>,
  checkError: null as Error | null,
  puts: [] as { key: string; type: string }[],
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }),
}));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
vi.mock("@/lib/ratelimit", () => ({ consumeRateLimit: async () => state.rateLimitOk }));
vi.mock("@/lib/usage/enforce", () => ({ readUserCapInputs: async () => state.access }));
vi.mock("@/lib/usage/ledger", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/usage/ledger")>();
  const { creditsFor } = await import("@/lib/engine/models/registry");
  const used = () => state.ledger.filter((r) => !r.released).reduce((s, r) => s + r.credits, 0);
  return {
    refusalBody: real.refusalBody,
    refusalEvent: real.refusalEvent,
    reserveRun: async (_sb: unknown, r: { costUsd: number; model: string }) => {
      const u = used();
      const credits = creditsFor(r.model);
      const limit = state.limit;
      if (limit !== null && (u >= limit || u + credits > limit)) {
        return { ok: false, reason: "credits_exhausted", credits, costUsd: r.costUsd, used: u, limit, resetsAt: "2026-10-01T00:00:00.000Z" };
      }
      const id = `res-${state.ledger.length + 1}`;
      state.ledger.push({ id, costUsd: r.costUsd, credits, released: false, model: r.model });
      return { ok: true, id, credits, costUsd: r.costUsd };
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
vi.mock("@/lib/storage/r2", () => ({
  r2Put: async (key: string, _buf: Buffer, type: string) => {
    state.puts.push({ key, type });
    return key;
  },
}));
vi.mock("@/lib/engine/providers", () => ({
  PROVIDERS: {
    fal: {
      name: "fal",
      submit: async (req: { endpoint: string; input: Record<string, unknown> }) => {
        if (state.submitError) throw state.submitError;
        state.submits.push(req);
        return { requestId: `upstream-req-${state.submits.length}` };
      },
      check: async () => {
        if (state.checkError) throw state.checkError;
        return state.jobState;
      },
      run: async () => "https://upstream.example.net/out.png",
    },
  },
}));

import { POST } from "@/app/api/engine/jobs/route";
import { GET } from "@/app/api/engine/jobs/[job]/route";
import { ProviderError } from "@/lib/engine/providers/types";
import { openJob, sealJob } from "@/lib/engine/gateway/token";

const verifiedUser = { id: "u1", email: "u@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" };
const SRC = "https://cdn.example.com/u1/p/v.png";

function submit(body: unknown) {
  return POST(new NextRequest("http://localhost/api/engine/jobs", { method: "POST", body: JSON.stringify(body) }));
}
const job = (over: Record<string, unknown> = {}, model = "nano-banana-pro") => ({
  model,
  input: { instruction: "warm oak", inputType: "photoreal_edit", resolution: "draft", sourceImageUrl: SRC, ...over },
});
function poll(token: string) {
  return GET(new Request(`http://localhost/api/engine/jobs/${token}`), { params: Promise.resolve({ job: token }) });
}
const active = () => state.ledger.filter((r) => !r.released);

beforeEach(() => {
  state.user = { ...verifiedUser };
  state.rateLimitOk = true;
  state.limit = 50;
  state.access = { tier: "trial", profileCap: null, approved: true };
  state.ledger = [];
  state.events = [];
  state.submits = [];
  state.submitError = null;
  state.jobState = { state: "queued", position: 3 };
  state.checkError = null;
  state.puts = [];
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { "content-type": "image/png" } })));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("engine gateway: submit guards (in order)", () => {
  it("401 when unauthenticated", async () => {
    state.user = null;
    expect((await submit(job())).status).toBe(401);
  });

  it("403 email_not_verified for an unconfirmed account", async () => {
    state.user = { id: "u1", email: "u@example.com" };
    const res = await submit(job());
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("email_not_verified");
  });

  it("429 when rate limited", async () => {
    state.rateLimitOk = false;
    expect((await submit(job())).status).toBe(429);
  });

  it("400 for an image URL that isn't on our CDN (no fetching the open web)", async () => {
    expect((await submit(job({ sourceImageUrl: "https://evil.example.com/x.png" }))).status).toBe(400);
    expect((await submit(job({ maskImageUrl: "http://169.254.169.254/latest" }))).status).toBe(400);
    expect(state.submits).toHaveLength(0);
  });

  it("400 unknown_model for anything but a registry key — provider paths included", async () => {
    for (const model of ["not-a-model", "vendor/nano-banana-pro/edit"]) {
      const res = await submit(job({}, model));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("unknown_model");
    }
  });

  it("403 not_approved before any money moves", async () => {
    state.access = { tier: "trial", profileCap: null, approved: false };
    const res = await submit(job());
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("not_approved");
    expect(state.ledger).toHaveLength(0);
  });

  it("403 resolution_exceeded on the built payload, before a reservation is taken", async () => {
    const res = await submit(job({ resolution: "final" })); // Nano at 4K
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("resolution_exceeded");
    expect(state.ledger).toHaveLength(0);
  });
});

describe("engine gateway: reservations and tokens", () => {
  it("reserves the model's price, queues it, and hands back an opaque token", async () => {
    const res = await submit(job());
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["job", "status"]);
    // The provider saw a concrete request; the browser saw none of it.
    expect(state.submits).toHaveLength(1);
    const raw = JSON.stringify(body);
    expect(raw).not.toContain("upstream-req-1");
    expect(raw).not.toContain(state.submits[0].endpoint);
    expect(active()[0]).toMatchObject({ costUsd: 0.15, requestId: "upstream-req-1", model: "nano-banana-pro" });
    expect(openJob(body.job, "u1")).toMatchObject({ k: "nano-banana-pro", r: "upstream-req-1" });
  });

  it("402 with the refusal in credits, never dollars, once the next render won't fit", async () => {
    state.limit = 20;
    await submit(job());
    const res = await submit(job());
    expect(res.status).toBe(402);
    const body = await res.json();
    expect(body).toMatchObject({ error: "credits_exhausted", used: 15, limit: 20, credits: 15 });
    expect(JSON.stringify(body)).not.toMatch(/usd|spent|cap|cost/i);
    expect(state.events.map((e) => e.type)).toContain("spend_rejected");
  });

  it("a Compare-style burst of parallel submits never books past the credits", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => submit(job())));
    expect(results.filter((r) => r.status === 202)).toHaveLength(3);
    expect(results.filter((r) => r.status === 402)).toHaveLength(3);
    expect(active().reduce((s, r) => s + r.credits, 0)).toBe(45);
  });

  it("a refused submit is released, logged, and answered with a code only", async () => {
    state.submitError = new ProviderError("content_blocked", "upstream says: flagged by fal safety at https://fal.media/x", 422);
    const res = await submit(job());
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body).toEqual({ error: "content_blocked" });
    expect(active()).toHaveLength(0);
    const failed = state.events.find((e) => e.type === "generate_failed");
    expect(JSON.stringify(failed)).not.toMatch(/fal|https?:/i);
  });

  it("an unlimited (admin) user is admitted without limit", async () => {
    state.limit = null;
    for (let i = 0; i < 8; i++) expect((await submit(job())).status).toBe(202);
    expect(active()).toHaveLength(8);
  });
});

describe("engine gateway: polling", () => {
  async function started() {
    return (await (await submit(job())).json()).job as string;
  }

  it("404 for a forged, tampered or someone else's token", async () => {
    const token = await started();
    expect((await poll("not-a-token")).status).toBe(404);
    expect((await poll(token.slice(0, -2) + (token.endsWith("A") ? "BB" : "AA"))).status).toBe(404);
    const theirs = sealJob({ u: "someone-else", k: "nano-banana-pro", p: "fal", e: "x", r: "y", t: Date.now() });
    expect((await poll(theirs)).status).toBe(404);
  });

  it("reports queue position, then running", async () => {
    const token = await started();
    expect(await (await poll(token)).json()).toEqual({ status: "queued", position: 3 });
    state.jobState = { state: "running" };
    expect(await (await poll(token)).json()).toEqual({ status: "running" });
  });

  it("copies a finished render to our storage and returns only our CDN URL", async () => {
    const token = await started();
    state.jobState = { state: "done", outputUrl: "https://upstream.example.net/files/out.png" };
    const body = await (await poll(token)).json();
    expect(body.status).toBe("done");
    expect(body.imageUrl).toMatch(/^https:\/\/cdn\.example\.com\/outputs\/u1\/[0-9a-f]{32}\.png$/);
    expect(JSON.stringify(body)).not.toContain("upstream");
    // A repeat poll rewrites the same object rather than minting another.
    await poll(token);
    expect(new Set(state.puts.map((p) => p.key)).size).toBe(1);
  });

  it("a failed job answers with its code and logs a scrubbed event", async () => {
    const token = await started();
    state.jobState = { state: "failed", code: "generation_failed", detail: "fal-ai/flux-lora-fill crashed" };
    expect(await (await poll(token)).json()).toEqual({ status: "failed", error: "generation_failed" });
    const failed = state.events.find((e) => e.type === "generate_failed");
    expect(JSON.stringify(failed)).not.toMatch(/fal/i);
  });

  it("503 while the engine is unreachable, so the browser keeps polling", async () => {
    const token = await started();
    state.checkError = new ProviderError("engine_unavailable", "socket hang up");
    const res = await poll(token);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "engine_unavailable" });
  });
});
