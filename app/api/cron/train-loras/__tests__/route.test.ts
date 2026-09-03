import { describe, it, expect, vi, beforeEach } from "vitest";

/** Thenable query stub: supports `await sb.from(x).select(y)` and `.select(y).eq(a, b)`. */
interface Query {
  eq: () => Query;
  then: (resolve: (value: { data: unknown; error: null }) => void) => void;
}
function q(data: unknown): Query {
  return { eq: () => q(data), then: (resolve) => resolve({ data, error: null }) };
}

const state = { firmLoras: [] as unknown[], trainingAssets: [] as unknown[] };

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: (table: string) => ({
      select: (cols: string) =>
        q(table === "training_assets" ? state.trainingAssets : cols.includes("request_id") ? state.firmLoras : []),
      update: () => ({ eq: async () => ({ error: null }) }),
      insert: () => ({ select: () => ({ single: async () => ({ data: { id: "lora1" } }) }) }),
    }),
  }),
}));

const logEvent = vi.fn();
vi.mock("@/lib/events", () => ({ logEvent: (...a: unknown[]) => logEvent(...a) }));
vi.mock("@/lib/flywheel/training", () => ({
  assembleDatasetZip: async () => "https://fal/zip",
  submitLoraTraining: async () => "req-1",
  pollLoraTraining: async () => ({ status: "pending" }),
}));

import { GET } from "../route";

const req = (auth?: string) =>
  ({ headers: { get: (h: string) => (h === "authorization" ? auth ?? null : null) } }) as never;

beforeEach(() => {
  logEvent.mockClear();
  state.firmLoras = [];
  state.trainingAssets = [];
  process.env.CRON_SECRET = "s3cret";
});

describe("GET /api/cron/train-loras", () => {
  it("rejects a request without the cron secret", async () => {
    expect((await GET(req())).status).toBe(401);
    expect((await GET(req("Bearer wrong"))).status).toBe(401);
  });

  it("rejects everything when CRON_SECRET is not configured", async () => {
    delete process.env.CRON_SECRET;
    expect((await GET(req("Bearer s3cret"))).status).toBe(401);
  });

  // With no training assets a healthy tick and a silently failing one are indistinguishable
  // from the outside. The event is the only proof the worker ran at all.
  it("records a tick event even when there is nothing to do", async () => {
    const res = await GET(req("Bearer s3cret"));
    expect(res.status).toBe(200);
    expect(logEvent).toHaveBeenCalledTimes(1);
    expect(logEvent.mock.calls[0][1]).toMatchObject({
      type: "cron_train_loras",
      payload: { advanced: 0, started: 0, eligibleCohorts: 0 },
    });
  });

  it("reports the counts it acted on", async () => {
    state.trainingAssets = Array.from({ length: 12 }, (_, i) => ({
      id: `a${i}`, user_id: "u1", org_id: "org1", winning_render_url: `r/${i}.png`,
    }));
    const res = await GET(req("Bearer s3cret"));
    expect(await res.json()).toMatchObject({ started: 1, eligibleCohorts: 1 });
    expect(logEvent.mock.calls[0][1].payload).toMatchObject({ started: 1, eligibleCohorts: 1 });
  });
});
