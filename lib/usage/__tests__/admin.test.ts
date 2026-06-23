import { describe, it, expect, afterEach } from "vitest";
import { buildAdminUsage } from "@/lib/usage/admin";

const ENV = { ...process.env };
afterEach(() => {
  process.env = { ...ENV };
});

const TODAY = "2026-06-23T00:00:00.000Z";
const NOW = new Date("2026-06-23T12:00:00.000Z");

function base() {
  return {
    now: NOW,
    todayStartIso: TODAY,
    globalCap: 10,
    profiles: [
      { id: "admin", email: "op@x.com", tier: "admin", daily_spend_cap_usd: null },
      { id: "alice", email: "alice@x.com", tier: "trial", daily_spend_cap_usd: null },
      { id: "bob", email: "bob@x.com", tier: "paid", daily_spend_cap_usd: null },
    ],
    projects: [
      { id: "pa", user_id: "alice" },
      { id: "pb", user_id: "bob" },
    ],
  };
}

describe("buildAdminUsage", () => {
  it("aggregates per-user spend today (fal + AI) sorted by spend desc", () => {
    process.env.DAILY_SPEND_CAP_PER_USER_USD = "0.5";
    const u = buildAdminUsage({
      ...base(),
      renders: [
        { project_id: "pa", cost_usd: 0.15, created_at: "2026-06-23T01:00:00Z", status: "ready" },
        { project_id: "pb", cost_usd: 0.03, created_at: "2026-06-23T02:00:00Z", status: "approved" },
      ],
      events: [
        { user_id: "alice", type: "ai_call", payload: { estimated_cost_usd: 0.001 }, created_at: "2026-06-23T03:00:00Z" },
      ],
    });

    expect(u.today.falCost).toBeCloseTo(0.18, 5);
    expect(u.today.aiCost).toBeCloseTo(0.001, 5);
    expect(u.today.total).toBeCloseTo(0.181, 5);
    // alice spent 0.15 + 0.001 > bob 0.03 → alice first
    expect(u.today.perUser[0].userId).toBe("alice");
    expect(u.today.perUser[0].spend).toBeCloseTo(0.151, 5);
    expect(u.today.perUser[0].pctOfCap).toBeCloseTo(0.151 / 0.5, 4);
  });

  it("counts spend rejections per user today", () => {
    const u = buildAdminUsage({
      ...base(),
      renders: [],
      events: [
        { user_id: "alice", type: "spend_rejected", payload: { reason: "spend_cap_exceeded_per_user" }, created_at: "2026-06-23T04:00:00Z" },
        { user_id: "alice", type: "spend_rejected", payload: {}, created_at: "2026-06-23T05:00:00Z" },
      ],
    });
    expect(u.today.rejectionsByUser[0]).toMatchObject({ userId: "alice", count: 2 });
  });

  it("rolls up daily totals and the funnel over the window", () => {
    const u = buildAdminUsage({
      ...base(),
      renders: [
        { project_id: "pa", cost_usd: 0.15, created_at: "2026-06-22T01:00:00Z", status: "approved" },
        { project_id: "pb", cost_usd: 0.03, created_at: "2026-06-23T02:00:00Z", status: "ready" },
      ],
      events: [
        { user_id: "alice", type: "ai_call", payload: { estimated_cost_usd: 0.002 }, created_at: "2026-06-23T03:00:00Z" },
      ],
    });
    const byDate = Object.fromEntries(u.last30.daily.map((d) => [d.date, d]));
    expect(byDate["2026-06-22"].falCost).toBeCloseTo(0.15, 5);
    expect(byDate["2026-06-23"].total).toBeCloseTo(0.032, 5);
    expect(u.last30.funnel).toEqual({ signups: 3, firstRender: 2, approvedRender: 1, paying: 1 });
    expect(u.last30.topSpenders[0].userId).toBe("alice");
  });

  it("excludes orphan renders whose project has no known owner", () => {
    const u = buildAdminUsage({
      ...base(),
      renders: [{ project_id: "ghost", cost_usd: 0.99, created_at: "2026-06-23T01:00:00Z" }],
      events: [],
    });
    expect(u.today.falCost).toBeCloseTo(0.99, 5); // counted in the global total
    expect(u.today.perUser).toHaveLength(0); // but not attributed to any user
  });
});
