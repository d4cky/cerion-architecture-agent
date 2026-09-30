import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  row: { improve_models: true, improve_models_locked: false, improve_models_updated_at: null as string | null },
  error: null as { code?: string; message?: string } | null,
  updates: [] as Record<string, unknown>[],
  events: [] as { type: string; payload?: unknown }[],
}));

function query() {
  const q = {
    select: () => q,
    eq: () => q,
    update: (patch: Record<string, unknown>) => {
      state.updates.push(patch);
      // The database guard: a locked account stays out whatever is sent.
      if ("improve_models" in patch) {
        state.row = {
          ...state.row,
          improve_models: state.row.improve_models_locked ? false : Boolean(patch.improve_models),
          improve_models_updated_at: "2026-09-30T00:00:00Z",
        };
      }
      return q;
    },
    maybeSingle: async () => (state.error ? { data: null, error: state.error } : { data: state.row, error: null }),
  };
  return q;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) }, from: () => query() }),
}));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
vi.mock("@/lib/events", () => ({ logEvent: async (_sb: unknown, e: { type: string; payload?: unknown }) => { state.events.push(e); } }));

import { GET, PUT } from "@/app/api/account/preferences/route";

const put = (body: unknown) => PUT(new NextRequest("http://localhost/api/account/preferences", { method: "PUT", body: JSON.stringify(body) }));

beforeEach(() => {
  state.user = { id: "u1" };
  state.row = { improve_models: true, improve_models_locked: false, improve_models_updated_at: null };
  state.error = null;
  state.updates = [];
  state.events = [];
});

describe("/api/account/preferences", () => {
  it("401 when signed out", async () => {
    state.user = null;
    expect((await GET()).status).toBe(401);
    expect((await put({ improveModels: false })).status).toBe(401);
  });

  it("reads the switch (on by default)", async () => {
    expect(await (await GET()).json()).toEqual({ available: true, improveModels: true, locked: false, updatedAt: null });
  });

  it("says unavailable before migration 0033, instead of failing the account page", async () => {
    state.error = { code: "42703", message: "column profiles.improve_models does not exist" };
    expect(await (await GET()).json()).toEqual({ available: false });
  });

  it("opts out, and records the choice", async () => {
    const res = await put({ improveModels: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ improveModels: false, updatedAt: "2026-09-30T00:00:00Z" });
    expect(state.updates).toEqual([{ improve_models: false }]);
    expect(state.events).toEqual([{ userId: "u1", type: "preference_changed", payload: { improve_models: false } }]);
  });

  it("never touches the operator's lock, and a locked account can't opt back in", async () => {
    state.row.improve_models_locked = true;
    state.row.improve_models = false;
    const res = await put({ improveModels: true, locked: false });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ improveModels: false, locked: true, error: "locked_by_agreement" });
    expect(state.updates).toEqual([{ improve_models: true }]);
  });

  it("400 for anything but a boolean", async () => {
    expect((await put({ improveModels: "yes" })).status).toBe(400);
  });
});
