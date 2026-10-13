import { describe, it, expect, vi, beforeEach } from "vitest";

const state = vi.hoisted(() => ({ inserts: [] as unknown[], fail: false }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: () => ({
      insert: async (row: unknown) => {
        if (state.fail) throw new Error("db down");
        state.inserts.push(row);
        return { error: null };
      },
    }),
  }),
}));

import { logServerError, scrubMessage } from "@/lib/ops/logServerError";

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("logServerError", () => {
  beforeEach(() => {
    state.inserts = [];
    state.fail = false;
  });

  it("strips Bearer tokens, emails and URLs and caps at 300 chars", () => {
    const out = scrubMessage("Bearer abc.def failed for jo@x.com at https://h/p?token=1 " + "x".repeat(400));
    expect(out).not.toMatch(/abc\.def|jo@x\.com|token=1/);
    expect(out).toContain("Bearer <redacted>");
    expect(out.length).toBeLessThanOrEqual(300);
  });

  it("inserts a server_error row with only route, code, message, deploy_sha", async () => {
    logServerError({ route: "/api/qc", code: 503, error: new Error("boom Bearer sekret") });
    await flush();
    expect(state.inserts).toEqual([
      { type: "server_error", payload: { route: "/api/qc", code: "503", message: "boom Bearer <redacted>", deploy_sha: null } },
    ]);
  });

  it("never throws when the insert fails", async () => {
    state.fail = true;
    expect(() => logServerError({ route: "/x", code: 500, error: new Error("e") })).not.toThrow();
    await flush();
  });
});
