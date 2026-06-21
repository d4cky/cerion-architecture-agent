import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  user: { id: "u1", email: "owner@x.com" } as { id: string; email?: string } | null,
  update: { data: { id: "c1" }, error: null } as { data: unknown; error: unknown },
  remove: { data: { id: "c1" }, error: null } as { data: unknown; error: unknown },
}));

function makeClient(resolve: (table: string, op: string) => unknown) {
  function builder(table: string) {
    let op = "select";
    const b: Record<string, unknown> = {};
    const chain = () => b;
    Object.assign(b, {
      select: chain,
      update: () => ((op = "update"), b),
      delete: () => ((op = "delete"), b),
      eq: chain,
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
      if (table === "render_comments" && op === "update") return state.update;
      if (table === "render_comments" && op === "delete") return state.remove;
      return { data: null, error: null };
    }),
}));

import { PATCH, DELETE } from "@/app/api/comments/[commentId]/route";

const ctx = { params: Promise.resolve({ commentId: "c1" }) };
function req(body?: unknown): NextRequest {
  return new Request("http://localhost/api/comments/c1", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }) as unknown as NextRequest;
}

beforeEach(() => {
  state.user = { id: "u1", email: "owner@x.com" };
  state.update = { data: { id: "c1" }, error: null };
  state.remove = { data: { id: "c1" }, error: null };
});

describe("comment PATCH", () => {
  it("401 when unauthenticated", async () => {
    state.user = null;
    expect((await PATCH(req({ resolved: true }), ctx)).status).toBe(401);
  });

  it("400 on invalid body", async () => {
    expect((await PATCH(req({ resolved: "yes" }), ctx)).status).toBe(400);
  });

  it("403 when RLS yields no updated row (not author/owner)", async () => {
    state.update = { data: null, error: null };
    expect((await PATCH(req({ resolved: true }), ctx)).status).toBe(403);
  });

  it("200 when the author/owner resolves", async () => {
    const res = await PATCH(req({ resolved: true }), ctx);
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
  });
});

describe("comment DELETE", () => {
  it("401 when unauthenticated", async () => {
    state.user = null;
    expect((await DELETE(req(), ctx)).status).toBe(401);
  });

  it("403 when RLS yields no deleted row", async () => {
    state.remove = { data: null, error: null };
    expect((await DELETE(req(), ctx)).status).toBe(403);
  });

  it("200 when the author/owner deletes", async () => {
    const res = await DELETE(req(), ctx);
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
  });
});
