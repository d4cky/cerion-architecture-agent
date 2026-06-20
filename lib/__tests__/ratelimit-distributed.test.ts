import { describe, it, expect, vi, beforeEach } from "vitest";

const state = vi.hoisted(() => ({
  rpc: (async () => ({ data: true as unknown, error: null as unknown })) as (
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: unknown }>,
}));

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    rpc: (_name: string, args: Record<string, unknown>) => state.rpc(args),
  }),
}));

import { consumeRateLimit } from "../ratelimit";

beforeEach(() => {
  state.rpc = async () => ({ data: true, error: null });
});

describe("consumeRateLimit (distributed)", () => {
  it("short-circuits to allowed for non-positive limits and never calls the RPC", async () => {
    let called = false;
    state.rpc = async () => {
      called = true;
      return { data: false, error: null };
    };
    expect(await consumeRateLimit("k", 0)).toBe(true);
    expect(await consumeRateLimit("k", -3)).toBe(true);
    expect(called).toBe(false);
  });

  it("allows when the RPC reports under the limit", async () => {
    state.rpc = async () => ({ data: true, error: null });
    expect(await consumeRateLimit("k:a", 5)).toBe(true);
  });

  it("blocks when the RPC reports over the limit", async () => {
    state.rpc = async () => ({ data: false, error: null });
    expect(await consumeRateLimit("k:b", 5)).toBe(false);
  });

  it("passes bucket, limit and a numeric window to the RPC", async () => {
    let received: Record<string, unknown> | undefined;
    state.rpc = async (args) => {
      received = args;
      return { data: true, error: null };
    };
    await consumeRateLimit("user1:enhance", 7, 60_000);
    expect(received?.p_bucket).toBe("user1:enhance");
    expect(received?.p_limit).toBe(7);
    expect(typeof received?.p_window).toBe("number");
  });

  it("falls back to in-memory when the RPC errors (migration not applied)", async () => {
    state.rpc = async () => ({ data: null, error: { message: "relation does not exist" } });
    const key = "fallback-err";
    for (let i = 0; i < 5; i++) expect(await consumeRateLimit(key, 5)).toBe(true);
    expect(await consumeRateLimit(key, 5)).toBe(false); // in-memory limit enforced
  });

  it("falls back to in-memory when the RPC throws", async () => {
    state.rpc = async () => {
      throw new Error("network down");
    };
    const key = "fallback-throw";
    for (let i = 0; i < 3; i++) expect(await consumeRateLimit(key, 3)).toBe(true);
    expect(await consumeRateLimit(key, 3)).toBe(false);
  });
});
