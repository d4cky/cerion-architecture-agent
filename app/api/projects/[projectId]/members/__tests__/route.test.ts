import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  user: { id: "owner", email: "owner@x.com" } as { id: string; email?: string } | null,
  projectOwner: "owner" as string | null, // null => project not found
  profileId: "invitee-id" as string | null, // null => invitee has no account yet (pending)
  insertError: null as { code?: string } | null,
  members: [] as Array<{ invited_email: string; role: string; user_id: string | null }>,
}));

// Minimal chainable Supabase builder: chain methods return `this`; terminals resolve
// from a (table, op) resolver. The builder is also awaitable (thenable) for `.order()`.
function makeClient(resolve: (table: string, op: string) => unknown) {
  function builder(table: string) {
    let op = "select";
    const b: Record<string, unknown> = {};
    const chain = () => b;
    Object.assign(b, {
      select: () => ((op = "select"), b),
      insert: () => ((op = "insert"), b),
      delete: () => ((op = "delete"), b),
      update: () => ((op = "update"), b),
      eq: chain,
      is: chain,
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
      if (table === "projects") return { data: state.projectOwner ? { user_id: state.projectOwner } : null, error: null };
      if (table === "project_members" && op === "insert") return { error: state.insertError };
      if (table === "project_members" && op === "delete") return { error: null };
      if (table === "project_members") return { data: state.members, error: null };
      return { data: null, error: null };
    }),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () =>
    makeClient((table) => {
      if (table === "profiles") return { data: state.profileId ? { id: state.profileId } : null, error: null };
      return { data: null, error: null };
    }),
}));
vi.mock("@/lib/ratelimit", () => ({ consumeRateLimit: async () => true }));
vi.mock("@/lib/events", () => ({ logEvent: async () => {} }));

import { GET, POST, DELETE } from "@/app/api/projects/[projectId]/members/route";

const ctx = { params: Promise.resolve({ projectId: "11111111-1111-1111-1111-111111111111" }) };
function req(body?: unknown): NextRequest {
  return new Request("http://localhost/api/projects/p/members", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }) as unknown as NextRequest;
}

beforeEach(() => {
  state.user = { id: "owner", email: "owner@x.com" };
  state.projectOwner = "owner";
  state.profileId = "invitee-id";
  state.insertError = null;
  state.members = [];
});

describe("members API", () => {
  it("GET 401 when unauthenticated", async () => {
    state.user = null;
    expect((await GET(req(), ctx)).status).toBe(401);
  });

  it("GET returns roster + isOwner", async () => {
    state.members = [{ invited_email: "a@x.com", role: "editor", user_id: "uid" }, { invited_email: "b@x.com", role: "viewer", user_id: null }];
    const json = await (await GET(req(), ctx)).json();
    expect(json.isOwner).toBe(true);
    expect(json.members).toEqual([
      { email: "a@x.com", role: "editor", status: "active" },
      { email: "b@x.com", role: "viewer", status: "pending" },
    ]);
  });

  it("POST invites and reports active when the invitee has an account", async () => {
    const res = await POST(req({ email: "New@X.com", role: "editor" }), ctx);
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe("active");
  });

  it("POST reports pending when the invitee has no account yet", async () => {
    state.profileId = null;
    expect((await (await POST(req({ email: "ghost@x.com" }), ctx)).json()).status).toBe("pending");
  });

  it("POST 403 when a non-owner tries to invite", async () => {
    state.projectOwner = "someone-else";
    expect((await POST(req({ email: "x@y.com" }), ctx)).status).toBe(403);
  });

  it("POST 400 on self-invite", async () => {
    expect((await POST(req({ email: "owner@x.com" }), ctx)).status).toBe(400);
  });

  it("POST 409 when already invited (unique violation)", async () => {
    state.insertError = { code: "23505" };
    expect((await POST(req({ email: "dup@x.com" }), ctx)).status).toBe(409);
  });

  it("POST 400 on invalid email", async () => {
    expect((await POST(req({ email: "not-an-email" }), ctx)).status).toBe(400);
  });

  it("DELETE 403 for a non-owner", async () => {
    state.projectOwner = "someone-else";
    const res = await DELETE(req({ email: "a@x.com" }), ctx);
    expect(res.status).toBe(403);
  });

  it("DELETE 200 for the owner", async () => {
    const res = await DELETE(req({ email: "a@x.com" }), ctx);
    expect(res.status).toBe(200);
  });
});
