import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  user: { id: "u1", email: "owner@x.com" } as { id: string; email?: string } | null,
  version: { project_id: "p1" } as { project_id: string } | null, // null => version not found
  list: [] as unknown[],
  insert: { data: { id: "new" }, error: null } as { data: unknown; error: unknown },
  rateOk: true,
}));

// Chainable Supabase stub. Crucially, select() does NOT change the pending op, so an
// insert().select().single() chain still resolves as an "insert" (the mutating verb wins).
function makeClient(resolve: (table: string, op: string) => unknown) {
  function builder(table: string) {
    let op = "select";
    const b: Record<string, unknown> = {};
    const chain = () => b;
    Object.assign(b, {
      select: chain,
      insert: () => ((op = "insert"), b),
      update: () => ((op = "update"), b),
      delete: () => ((op = "delete"), b),
      eq: chain,
      order: chain,
      single: () => Promise.resolve(resolve(table, op)),
      maybeSingle: () => Promise.resolve(resolve(table, op)),
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
        Promise.resolve(resolve(table, op)).then(res, rej),
    });
    return b;
  }
  return { from: builder, auth: { getUser: async () => ({ data: { user: state.user } }) } };
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () =>
    makeClient((table, op) => {
      if (table === "render_versions") return { data: state.version, error: null };
      if (table === "render_comments" && op === "insert") return state.insert;
      if (table === "render_comments") return { data: state.list, error: null };
      return { data: null, error: null };
    }),
}));
vi.mock("@/lib/ratelimit", () => ({ consumeRateLimit: async () => state.rateOk }));
vi.mock("@/lib/events", () => ({ logEvent: async () => {} }));

import { GET, POST } from "@/app/api/versions/[versionId]/comments/route";

const ctx = { params: Promise.resolve({ versionId: "v1" }) };
function req(body?: unknown): NextRequest {
  return new Request("http://localhost/api/versions/v1/comments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }) as unknown as NextRequest;
}

beforeEach(() => {
  state.user = { id: "u1", email: "owner@x.com" };
  state.version = { project_id: "p1" };
  state.list = [];
  state.insert = { data: { id: "new" }, error: null };
  state.rateOk = true;
});

describe("version comments API", () => {
  it("GET 401 when unauthenticated", async () => {
    state.user = null;
    expect((await GET(req(), ctx)).status).toBe(401);
  });

  it("GET returns the comment list", async () => {
    state.list = [{ id: "c1", body: "hi" }];
    const json = await (await GET(req(), ctx)).json();
    expect(json.comments).toEqual([{ id: "c1", body: "hi" }]);
  });

  it("POST 401 when unauthenticated", async () => {
    state.user = null;
    expect((await POST(req({ body: "x", x: 0.1, y: 0.1 }), ctx)).status).toBe(401);
  });

  it("POST 429 when rate limited", async () => {
    state.rateOk = false;
    expect((await POST(req({ body: "x", x: 0.1, y: 0.1 }), ctx)).status).toBe(429);
  });

  it("POST 400 on invalid body (empty text)", async () => {
    expect((await POST(req({ body: "", x: 0.1, y: 0.1 }), ctx)).status).toBe(400);
  });

  it("POST 400 on out-of-range coordinates", async () => {
    expect((await POST(req({ body: "hi", x: 2, y: 0.1 }), ctx)).status).toBe(400);
  });

  it("POST 404 when the version does not exist", async () => {
    state.version = null;
    expect((await POST(req({ body: "hi", x: 0.1, y: 0.1 }), ctx)).status).toBe(404);
  });

  it("POST 403 when the insert is rejected by RLS", async () => {
    state.insert = { data: null, error: { message: "rls" } };
    expect((await POST(req({ body: "hi", x: 0.1, y: 0.1 }), ctx)).status).toBe(403);
  });

  it("POST 201 with the created comment on success", async () => {
    state.insert = { data: { id: "new", body: "hi" }, error: null };
    const res = await POST(req({ body: "hi", x: 0.2, y: 0.3 }), ctx);
    expect(res.status).toBe(201);
    expect((await res.json()).comment).toEqual({ id: "new", body: "hi" });
  });
});
