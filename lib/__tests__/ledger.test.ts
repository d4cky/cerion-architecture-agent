import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordLedgerSpend, sumLedgerTodayUsd } from "../spend";

/** Minimal chainable fake of the supabase query builder used by the ledger helpers. */
function fakeService(rows: { cost_usd: number; user_id?: string }[]) {
  const inserted: Record<string, unknown>[] = [];
  const client = {
    from() {
      let filterUser: string | undefined;
      const builder = {
        insert(row: Record<string, unknown>) {
          inserted.push(row);
          return Promise.resolve({ error: null });
        },
        select() {
          return builder;
        },
        gte() {
          return builder;
        },
        eq(_col: string, val: string) {
          filterUser = val;
          return builder;
        },
        then(resolve: (v: { data: unknown }) => unknown) {
          const data = filterUser ? rows.filter((r) => r.user_id === filterUser) : rows;
          return Promise.resolve({ data }).then(resolve);
        },
      };
      return builder;
    },
  } as unknown as SupabaseClient;
  return { client, inserted };
}

describe("recordLedgerSpend", () => {
  it("writes a positive-cost row", async () => {
    const { client, inserted } = fakeService([]);
    await recordLedgerSpend(client, { userId: "u1", kind: "fal", costUsd: 0.15, target: "t" });
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ user_id: "u1", kind: "fal", cost_usd: 0.15 });
  });

  it("is a no-op for zero / negative / NaN cost (never books free or negative spend)", async () => {
    const { client, inserted } = fakeService([]);
    await recordLedgerSpend(client, { userId: "u1", kind: "ai", costUsd: 0 });
    await recordLedgerSpend(client, { userId: "u1", kind: "ai", costUsd: -1 });
    await recordLedgerSpend(client, { userId: "u1", kind: "ai", costUsd: Number.NaN });
    expect(inserted).toHaveLength(0);
  });
});

describe("sumLedgerTodayUsd", () => {
  const rows = [
    { cost_usd: 0.15, user_id: "u1" },
    { cost_usd: 0.03, user_id: "u1" },
    { cost_usd: 0.5, user_id: "u2" },
  ];

  it("sums all users when no userId is given (global backstop)", async () => {
    const { client } = fakeService(rows);
    expect(await sumLedgerTodayUsd(client)).toBeCloseTo(0.68);
  });

  it("scopes to a single user when userId is given (per-user cap)", async () => {
    const { client } = fakeService(rows);
    expect(await sumLedgerTodayUsd(client, "u1")).toBeCloseTo(0.18);
    expect(await sumLedgerTodayUsd(client, "u2")).toBeCloseTo(0.5);
  });
});
