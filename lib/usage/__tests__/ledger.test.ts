import { describe, it, expect, vi, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getUsageStatus,
  isMissingFunction,
  legacyAdmit,
  refusalBody,
  releaseSpend,
  reserveCredits,
  reserveRun,
  reserveSpend,
  settleCredits,
  settleSpend,
} from "@/lib/usage/ledger";

// The SQL functions themselves are tested against Postgres (scripts/test-migrations.sh). These
// tests cover the TypeScript side: mapping RPC results, and falling back to the pre-0030
// behaviour when the functions aren't deployed yet.

const MISSING = { code: "PGRST202", message: "Could not find the function public.spend_reserve" };

type Rpc = (fn: string, args: Record<string, unknown>) => { data: unknown; error: unknown };

/** Minimal client: an rpc stub plus a from() that serves `profiles` + `spend_ledger` for the legacy path. */
function client(rpc: Rpc, legacy: { profile?: Record<string, unknown>; ledger?: { cost_usd: number; user_id: string }[] } = {}) {
  const calls: { table: string; op: string; payload?: unknown }[] = [];
  const from = (table: string) => {
    const filters: Record<string, unknown> = {};
    const chain: Record<string, unknown> = {};
    const self = () => chain;
    chain.select = self;
    chain.gte = self;
    chain.eq = (col: string, v: unknown) => {
      filters[col] = v;
      return chain;
    };
    chain.maybeSingle = async () => ({ data: table === "profiles" ? legacy.profile ?? null : null });
    chain.insert = (payload: unknown) => {
      calls.push({ table, op: "insert", payload });
      return { select: () => ({ single: async () => ({ data: { id: "legacy-1" }, error: null }) }) };
    };
    chain.delete = () => {
      calls.push({ table, op: "delete" });
      return chain;
    };
    chain.update = (payload: unknown) => {
      calls.push({ table, op: "update", payload });
      return chain;
    };
    // Awaiting the chain (legacy sum) resolves to today's ledger rows, filtered by user if asked.
    chain.then = (resolve: (v: unknown) => void) =>
      resolve({
        data: (legacy.ledger ?? []).filter((r) => !filters.user_id || r.user_id === filters.user_id),
      });
    return chain;
  };
  const sb = { rpc: async (fn: string, args: Record<string, unknown>) => rpc(fn, args), from } as unknown as SupabaseClient;
  return { sb, calls };
}

const ENV = { ...process.env };
afterEach(() => {
  process.env = { ...ENV };
  vi.restoreAllMocks();
});

describe("isMissingFunction", () => {
  it("recognises PostgREST and Postgres 'no such function' errors only", () => {
    expect(isMissingFunction(MISSING)).toBe(true);
    expect(isMissingFunction({ code: "42883", message: "function spend_status(uuid) does not exist" })).toBe(true);
    expect(isMissingFunction({ code: "42501", message: "permission denied" })).toBe(false);
    expect(isMissingFunction(null)).toBe(false);
  });
});

describe("getUsageStatus", () => {
  it("maps spend_status's credits (numerics arrive as strings from PostgREST)", async () => {
    const { sb } = client(() => ({
      data: {
        tier: "paid", label: "Studio", approved: true, tier_cap: "5.00", self_cap: null, cap: "5.00",
        spent: "1.20000", global_cap: "10.00", global_spent: "3", resets_at: "2026-10-01T00:00:00+00:00",
        included_used: 1, included_limit: 3,
        credits_used: "150", credits_limit: 600, credit_period: "month", credits_resets_at: "2026-10-01T00:00:00+00:00",
      },
      error: null,
    }));
    const s = await getUsageStatus(sb, "u1");
    expect(s).toMatchObject({
      tier: "paid", planLabel: "Studio", state: "ok", source: "ledger",
      credits: { used: 150, limit: 600, remaining: 450, period: "month", resetsAt: "2026-10-01T00:00:00.000Z" },
      included: { used: 1, limit: 3, remaining: 2 },
      dayResetsAt: "2026-10-01T00:00:00.000Z",
    });
    expect(JSON.stringify(s)).not.toMatch(/usd|spent|cap/i);
  });

  it("before 0036, shows the daily dollar cap as credits at one per cent", async () => {
    const { sb } = client(() => ({
      data: { tier: "trial", label: "Trial", approved: true, tier_cap: "0.50", self_cap: null, cap: "0.50", spent: "0.15", global_cap: "10", global_spent: "1", resets_at: "2026-10-01T00:00:00Z" },
      error: null,
    }));
    expect((await getUsageStatus(sb, "u1")).credits).toMatchObject({ used: 15, limit: 50, remaining: 35, period: "day" });
  });

  it("maps an unlimited operator", async () => {
    const { sb } = client(() => ({
      data: { tier: "admin", label: "Operator", approved: true, tier_cap: null, self_cap: null, cap: null, spent: 9, global_cap: null, global_spent: 9, resets_at: "2026-10-01T00:00:00Z", credits_used: 900, credits_limit: null, credit_period: "month", credits_resets_at: "2026-10-01T00:00:00Z" },
      error: null,
    }));
    expect((await getUsageStatus(sb, "u1")).state).toBe("uncapped");
  });

  it("falls back to env caps + ledger sum when the functions aren't deployed", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env.DAILY_SPEND_CAP_PER_USER_USD = "0.5";
    process.env.DAILY_SPEND_CAP_GLOBAL_USD = "10";
    const { sb } = client(() => ({ data: null, error: MISSING }), {
      profile: { tier: "trial", daily_spend_cap_usd: null, approved: true },
      ledger: [{ user_id: "u1", cost_usd: 0.15 }, { user_id: "u2", cost_usd: 1 }],
    });
    const s = await getUsageStatus(sb, "u1");
    expect(s).toMatchObject({ source: "legacy", credits: { used: 15, limit: 50, remaining: 35 } });
  });

  it("throws on any other database error rather than guessing", async () => {
    const { sb } = client(() => ({ data: null, error: { code: "57014", message: "statement timeout" } }));
    await expect(getUsageStatus(sb, "u1")).rejects.toThrow(/statement timeout/);
  });
});

describe("reserveCredits (0036)", () => {
  const AT = "2026-10-01T00:00:00Z";

  it("passes credits and the rounded cost, and maps an admission", async () => {
    let args: Record<string, unknown> = {};
    const { sb } = client((_fn, a) => {
      args = a;
      return { data: { ok: true, id: "c1", used: 15, limit: 600, credits: 15, period: "month", resets_at: AT }, error: null };
    });
    const r = await reserveCredits(sb, { userId: "u1", costUsd: 0.1 + 0.05, credits: 15, kind: "fal", target: "t" });
    expect(args).toMatchObject({ p_user: "u1", p_cost: 0.15, p_credits: 15, p_kind: "fal", p_target: "t" });
    expect(r).toEqual({ ok: true, id: "c1", credits: 15, costUsd: 0.15 });
  });

  it("maps credits_exhausted, and the browser's copy of it carries no dollars", async () => {
    const { sb } = client(() => ({
      data: { ok: false, reason: "credits_exhausted", used: 595, limit: 600, credits: 15, period: "month", resets_at: AT },
      error: null,
    }));
    const r = await reserveCredits(sb, { userId: "u1", costUsd: 0.15, credits: 15, kind: "fal" });
    expect(r).toMatchObject({ ok: false, reason: "credits_exhausted", used: 595, limit: 600, credits: 15, resetsAt: "2026-10-01T00:00:00.000Z" });
    if (r.ok) throw new Error("expected a refusal");
    expect(refusalBody(r)).toEqual({ error: "credits_exhausted", used: 595, limit: 600, credits: 15, resetsAt: "2026-10-01T00:00:00.000Z" });
  });

  it("keeps the service-wide backstop's dollars for the operator only", async () => {
    const { sb } = client(() => ({
      data: { ok: false, reason: "spend_cap_exceeded_global", spent: 10, cap: 10, cost: 0.03, resets_at: AT },
      error: null,
    }));
    const r = await reserveCredits(sb, { userId: "u1", costUsd: 0.03, credits: 3, kind: "fal" });
    expect(r).toMatchObject({ ok: false, reason: "spend_cap_exceeded_global", spentUsd: 10, capUsd: 10 });
    if (r.ok) throw new Error("expected a refusal");
    expect(JSON.stringify(refusalBody(r))).not.toMatch(/usd|spent|cap"|cost/i);
  });

  it("before 0036 is applied, falls back to the daily dollar rule", async () => {
    const fns: string[] = [];
    const { sb } = client((fn) => {
      fns.push(fn);
      return fn === "spend_reserve_credits"
        ? { data: null, error: { code: "PGRST202", message: "Could not find the function public.spend_reserve_credits" } }
        : { data: { ok: true, id: "d1", spent: 0.15, cap: 0.5, resets_at: AT }, error: null };
    });
    expect(await reserveCredits(sb, { userId: "u1", costUsd: 0.15, credits: 15, kind: "fal" })).toMatchObject({ ok: true, id: "d1", credits: 15 });
    expect(fns).toEqual(["spend_reserve_credits", "spend_reserve"]);
  });
});

describe("reserveSpend (the pre-credits daily rule)", () => {
  it("passes the rounded cost to spend_reserve and maps an admission", async () => {
    let args: Record<string, unknown> = {};
    const { sb } = client((_fn, a) => {
      args = a;
      return { data: { ok: true, id: "r1", spent: "0.15", cap: "0.50", resets_at: "2026-10-01T00:00:00Z" }, error: null };
    });
    const r = await reserveSpend(sb, { userId: "u1", costUsd: 0.1 + 0.05, kind: "fal", target: "t" });
    expect(args).toMatchObject({ p_user: "u1", p_cost: 0.15, p_kind: "fal", p_target: "t" });
    expect(r).toMatchObject({ ok: true, id: "r1", costUsd: 0.15 });
  });

  it("maps a refusal", async () => {
    const { sb } = client(() => ({
      data: { ok: false, reason: "spend_cap_exceeded_global", spent: 10, cap: 10, resets_at: "2026-10-01T00:00:00Z" },
      error: null,
    }));
    expect(await reserveSpend(sb, { userId: "u1", costUsd: 0.03, kind: "fal" })).toMatchObject({
      ok: false, reason: "spend_cap_exceeded_global", spentUsd: 10, capUsd: 10,
    });
  });

  it("legacy fallback: admits and inserts a ledger row up front", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env.DAILY_SPEND_CAP_PER_USER_USD = "0.5";
    process.env.DAILY_SPEND_CAP_GLOBAL_USD = "10";
    const { sb, calls } = client(() => ({ data: null, error: MISSING }), {
      profile: { tier: "trial", approved: true },
      ledger: [{ user_id: "u1", cost_usd: 0.3 }],
    });
    const r = await reserveSpend(sb, { userId: "u1", costUsd: 0.15, kind: "fal" });
    expect(r).toMatchObject({ ok: true, id: "legacy-1" });
    expect(calls).toContainEqual(expect.objectContaining({ table: "spend_ledger", op: "insert" }));
  });

  it("legacy fallback: refuses without inserting when the request would cross the cap", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env.DAILY_SPEND_CAP_PER_USER_USD = "0.5";
    const { sb, calls } = client(() => ({ data: null, error: MISSING }), {
      profile: { tier: "trial", approved: true },
      ledger: [{ user_id: "u1", cost_usd: 0.4 }],
    });
    expect((await reserveSpend(sb, { userId: "u1", costUsd: 0.15, kind: "fal" })).ok).toBe(false);
    expect(calls.filter((c) => c.op === "insert")).toHaveLength(0);
  });
});

describe("reserveRun (plan-included tools, then credits)", () => {
  const AT = "2026-10-01T00:00:00Z";

  it("books an included tool on the allowance, not credits", async () => {
    const fns: string[] = [];
    const { sb } = client((fn) => {
      fns.push(fn);
      return { data: { ok: true, id: "i1", included: true, used: 1, limit: 3, resets_at: AT }, error: null };
    });
    const r = await reserveRun(sb, { userId: "u1", costUsd: 0.05, kind: "fal", model: "structural-lines" });
    expect(fns).toEqual(["spend_reserve_included"]);
    expect(r).toMatchObject({ ok: true, id: "i1", included: true, credits: 0 });
  });

  it("charges an included tool its credit price once today's allowance is used up", async () => {
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const { sb } = client((fn, args) => {
      calls.push({ fn, args });
      return fn === "spend_reserve_included"
        ? { data: { ok: false, reason: "included_exhausted", used: 3, limit: 3, resets_at: AT }, error: null }
        : { data: { ok: true, id: "m1", used: 12, limit: 600, credits: 12, period: "month", resets_at: AT }, error: null };
    });
    const r = await reserveRun(sb, { userId: "u1", costUsd: 0.12, kind: "fal", model: "enhance-4k" });
    expect(calls.map((c) => c.fn)).toEqual(["spend_reserve_included", "spend_reserve_credits"]);
    expect(calls[1].args).toMatchObject({ p_credits: 12, p_cost: 0.12 });
    expect(r).toMatchObject({ ok: true, id: "m1", credits: 12 });
    expect(r.ok && r.included).toBeFalsy();
  });

  it("the global backstop refuses an included tool outright", async () => {
    const fns: string[] = [];
    const { sb } = client((fn) => {
      fns.push(fn);
      return { data: { ok: false, reason: "spend_cap_exceeded_global", spent: 10, cap: 10, resets_at: AT }, error: null };
    });
    const r = await reserveRun(sb, { userId: "u1", costUsd: 0.05, kind: "fal", model: "surgical-fill" });
    expect(fns).toEqual(["spend_reserve_included"]);
    expect(r).toMatchObject({ ok: false, reason: "spend_cap_exceeded_global" });
  });

  it("before 0035 is applied, included tools are charged credits", async () => {
    const { sb } = client((fn) =>
      fn === "spend_reserve_included"
        ? { data: null, error: { code: "PGRST202", message: "Could not find the function public.spend_reserve_included" } }
        : { data: { ok: true, id: "m2", used: 5, limit: 600, credits: 5, period: "month", resets_at: AT }, error: null },
    );
    expect(await reserveRun(sb, { userId: "u1", costUsd: 0.05, kind: "fal", model: "structural-depth" })).toMatchObject({ ok: true, id: "m2", credits: 5 });
  });

  it("other models go straight to credits at their price", async () => {
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const { sb } = client((fn, args) => {
      calls.push({ fn, args });
      return { data: { ok: true, id: "m3", used: 15, limit: 600, credits: 15, period: "month", resets_at: AT }, error: null };
    });
    await reserveRun(sb, { userId: "u1", costUsd: 0.15, kind: "fal", model: "nano-banana-pro" });
    expect(calls.map((c) => c.fn)).toEqual(["spend_reserve_credits"]);
    expect(calls[0].args).toMatchObject({ p_credits: 15 });
  });
});

describe("releaseSpend / settleSpend", () => {
  it("never throw, even when the database does", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { sb } = client(() => ({ data: null, error: { code: "08006", message: "connection lost" } }));
    await expect(releaseSpend(sb, "r1")).resolves.toBeUndefined();
    await expect(settleSpend(sb, "r1", { costUsd: 0.1 })).resolves.toBeUndefined();
    await expect(settleCredits(sb, "r1", 5)).resolves.toBeUndefined();
  });

  it("legacy release deletes the row (there is no released_at column yet)", async () => {
    const { sb, calls } = client(() => ({ data: null, error: MISSING }));
    await releaseSpend(sb, "r1");
    expect(calls).toContainEqual(expect.objectContaining({ table: "spend_ledger", op: "delete" }));
  });
});

describe("legacyAdmit (the same rule as spend_reserve, on env-var caps)", () => {
  it("admits under both caps and exactly at the cap", () => {
    process.env.DAILY_SPEND_CAP_PER_USER_USD = "0.5";
    process.env.DAILY_SPEND_CAP_GLOBAL_USD = "10";
    expect(legacyAdmit({ tier: "trial", profileCap: null, spent: 0.2, globalSpent: 1, costUsd: 0.15 }).ok).toBe(true);
    expect(legacyAdmit({ tier: "trial", profileCap: null, spent: 0.35, globalSpent: 1, costUsd: 0.15 }).ok).toBe(true);
  });

  it("refuses a request that would cross the per-user cap", () => {
    process.env.DAILY_SPEND_CAP_PER_USER_USD = "0.5";
    process.env.DAILY_SPEND_CAP_GLOBAL_USD = "10";
    const d = legacyAdmit({ tier: "trial", profileCap: null, spent: 0.4, globalSpent: 1, costUsd: 0.15 });
    expect(d).toMatchObject({ ok: false, reason: "spend_cap_exceeded_per_user", spentUsd: 0.4, capUsd: 0.5 });
  });

  it("checks the global backstop first, and applies it to admins", () => {
    process.env.DAILY_SPEND_CAP_GLOBAL_USD = "10";
    expect(legacyAdmit({ tier: "trial", profileCap: null, spent: 5, globalSpent: 11, costUsd: 0 })).toMatchObject({
      ok: false, reason: "spend_cap_exceeded_global",
    });
    expect(legacyAdmit({ tier: "admin", profileCap: null, spent: 9999, globalSpent: 1, costUsd: 1 }).ok).toBe(true);
    expect(legacyAdmit({ tier: "admin", profileCap: null, spent: 0, globalSpent: 10, costUsd: 0 }).ok).toBe(false);
  });
});
