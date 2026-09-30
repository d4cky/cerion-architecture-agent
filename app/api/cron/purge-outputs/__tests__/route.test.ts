import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const r2 = {
  listed: [] as string[],
  listArgs: [] as { prefix: string; before: Date }[],
  deleted: [] as string[][],
};
vi.mock("@/lib/storage/r2", () => ({
  r2ListOlderThan: async (prefix: string, before: Date) => {
    r2.listArgs.push({ prefix, before });
    return r2.listed;
  },
  r2Delete: async (keys: string[]) => {
    r2.deleted.push(keys);
  },
}));
vi.mock("@/lib/engine/gateway/jobs", () => ({ OUTPUTS_PREFIX: "outputs/", OUTPUT_RETENTION_DAYS: 30 }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
const logEvent = vi.fn();
vi.mock("@/lib/events", () => ({ logEvent: (...a: unknown[]) => logEvent(...a) }));

import { GET } from "../route";

const req = (auth?: string) =>
  ({ headers: { get: (h: string) => (h === "authorization" ? auth ?? null : null) } }) as never;

beforeEach(() => {
  r2.listed = [];
  r2.listArgs = [];
  r2.deleted = [];
  logEvent.mockClear();
  process.env.CRON_SECRET = "s3cret";
});
afterEach(() => {
  delete process.env.CRON_SECRET;
});

describe("GET /api/cron/purge-outputs", () => {
  it("refuses callers without the cron secret, and deletes nothing", async () => {
    expect((await GET(req())).status).toBe(401);
    expect((await GET(req("Bearer wrong"))).status).toBe(401);
    delete process.env.CRON_SECRET;
    expect((await GET(req("Bearer "))).status).toBe(401);
    expect(r2.listArgs).toHaveLength(0);
    expect(r2.deleted).toHaveLength(0);
  });

  it("deletes candidates older than 30 days, only under outputs/", async () => {
    r2.listed = ["outputs/u1/a.png", "outputs/u2/b.webp", "u1/p1/v1.png"];
    const t0 = Date.now();
    const res = await GET(req("Bearer s3cret"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: 2 });

    expect(r2.listArgs[0].prefix).toBe("outputs/");
    const ageDays = (t0 - r2.listArgs[0].before.getTime()) / 86_400_000;
    expect(ageDays).toBeGreaterThan(29.99);
    expect(ageDays).toBeLessThan(30.01);

    // A key outside the prefix never reaches the delete, whatever the listing returns.
    expect(r2.deleted).toEqual([["outputs/u1/a.png", "outputs/u2/b.webp"]]);
    expect(logEvent).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ type: "cron_purge_outputs" }));
  });

  it("records a run even when there is nothing to purge", async () => {
    const res = await GET(req("Bearer s3cret"));
    expect(await res.json()).toEqual({ deleted: 0 });
    expect(logEvent).toHaveBeenCalledTimes(1);
  });
});
