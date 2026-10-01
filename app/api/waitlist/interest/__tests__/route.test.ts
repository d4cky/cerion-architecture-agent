import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  updates: [] as { row: Record<string, unknown>; id: string }[],
  error: null as { code?: string; message: string } | null,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from: () => ({
      update: (row: Record<string, unknown>) => ({
        eq: async (_col: string, id: string) => {
          if (!state.error) state.updates.push({ row, id });
          return { error: state.error };
        },
      }),
    }),
  }),
}));

import { PUT } from "@/app/api/waitlist/interest/route";

const send = (body: unknown) =>
  PUT(new NextRequest("http://localhost/api/waitlist/interest", { method: "PUT", body: JSON.stringify(body) }));

beforeEach(() => {
  state.user = { id: "u1" };
  state.updates = [];
  state.error = null;
});

describe("PUT /api/waitlist/interest", () => {
  it("saves the plan and payer on the caller's own row", async () => {
    const res = await send({ plan: "solo", payer: "firm" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ plan: "solo", payer: "firm" });
    expect(state.updates).toHaveLength(1);
    expect(state.updates[0].id).toBe("u1");
    expect(state.updates[0].row).toMatchObject({ plan_interest: "solo", payer: "firm" });
    expect(typeof state.updates[0].row.interest_at).toBe("string");
  });

  it("accepts a plan without a payer", async () => {
    const res = await send({ plan: "unsure" });
    expect(res.status).toBe(200);
    expect(state.updates[0].row).toMatchObject({ plan_interest: "unsure", payer: null });
  });

  it("needs a session", async () => {
    state.user = null;
    expect((await send({ plan: "studio" })).status).toBe(401);
    expect(state.updates).toHaveLength(0);
  });

  it("refuses answers the question doesn't offer", async () => {
    for (const body of [{ plan: "enterprise" }, { plan: "solo", payer: "boss" }, {}, { plan: "solo", approved: true, tier: "admin" }]) {
      const res = await send(body);
      if (res.status === 200) {
        // Extra keys are dropped, never written: only the three answer columns reach the database.
        expect(Object.keys(state.updates.at(-1)!.row).sort()).toEqual(["interest_at", "payer", "plan_interest"]);
      } else {
        expect(res.status).toBe(400);
      }
    }
    expect(state.updates.every((u) => !("approved" in u.row) && !("tier" in u.row))).toBe(true);
  });

  it("reports 503 before migration 0037 is applied", async () => {
    state.error = { code: "PGRST204", message: "Could not find the 'plan_interest' column of 'profiles' in the schema cache" };
    expect((await send({ plan: "studio" })).status).toBe(503);
  });
});
