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
  it("aggregates per-user spend today from the ledger, sorted by spend desc", () => {
    process.env.DAILY_SPEND_CAP_PER_USER_USD = "0.5";
    const u = buildAdminUsage({
      ...base(),
      // Render/event rows drive COUNTS; the ledger is the money source of truth.
      renders: [
        { project_id: "pa", cost_usd: 0.15, created_at: "2026-06-23T01:00:00Z", status: "ready" },
        { project_id: "pb", cost_usd: 0.03, created_at: "2026-06-23T02:00:00Z", status: "approved" },
      ],
      events: [
        { user_id: "alice", type: "ai_call", payload: { estimated_cost_usd: 0.001 }, created_at: "2026-06-23T03:00:00Z" },
      ],
      ledger: [
        { user_id: "alice", kind: "fal", cost_usd: 0.15, created_at: "2026-06-23T01:00:00Z" },
        { user_id: "bob", kind: "fal", cost_usd: 0.03, created_at: "2026-06-23T02:00:00Z" },
        { user_id: "alice", kind: "ai", cost_usd: 0.001, created_at: "2026-06-23T03:00:00Z" },
      ],
    });

    expect(u.today.falCost).toBeCloseTo(0.18, 5);
    expect(u.today.aiCost).toBeCloseTo(0.001, 5);
    expect(u.today.total).toBeCloseTo(0.181, 5);
    // alice spent 0.15 + 0.001 > bob 0.03 → alice first
    expect(u.today.perUser[0].userId).toBe("alice");
    expect(u.today.perUser[0].spend).toBeCloseTo(0.151, 5);
    expect(u.today.perUser[0].pctOfCap).toBeCloseTo(0.151 / 0.5, 4);
    // Render count still comes from render_versions.
    expect(u.today.perUser[0].renders).toBe(1);
  });

  it("counts spend rejections per user today", () => {
    const u = buildAdminUsage({
      ...base(),
      renders: [],
      ledger: [],
      events: [
        { user_id: "alice", type: "spend_rejected", payload: { reason: "spend_cap_exceeded_per_user" }, created_at: "2026-06-23T04:00:00Z" },
        { user_id: "alice", type: "spend_rejected", payload: {}, created_at: "2026-06-23T05:00:00Z" },
      ],
    });
    expect(u.today.rejectionsByUser[0]).toMatchObject({ userId: "alice", count: 2 });
  });

  it("rolls up daily totals (from ledger) and the funnel (from renders) over the window", () => {
    const u = buildAdminUsage({
      ...base(),
      renders: [
        { project_id: "pa", cost_usd: 0.15, created_at: "2026-06-22T01:00:00Z", status: "approved" },
        { project_id: "pb", cost_usd: 0.03, created_at: "2026-06-23T02:00:00Z", status: "ready" },
      ],
      events: [
        { user_id: "alice", type: "ai_call", payload: { estimated_cost_usd: 0.002 }, created_at: "2026-06-23T03:00:00Z" },
      ],
      ledger: [
        { user_id: "alice", kind: "fal", cost_usd: 0.15, created_at: "2026-06-22T01:00:00Z" },
        { user_id: "bob", kind: "fal", cost_usd: 0.03, created_at: "2026-06-23T02:00:00Z" },
        { user_id: "alice", kind: "ai", cost_usd: 0.002, created_at: "2026-06-23T03:00:00Z" },
      ],
    });
    const byDate = Object.fromEntries(u.last30.daily.map((d) => [d.date, d]));
    expect(byDate["2026-06-22"].falCost).toBeCloseTo(0.15, 5);
    expect(byDate["2026-06-23"].total).toBeCloseTo(0.032, 5);
    expect(u.last30.funnel).toEqual({ signups: 3, firstRender: 2, approvedRender: 1, enhancedRender: 0, paying: 1 });
    expect(u.last30.topSpenders[0].userId).toBe("alice");
  });

  it("counts a null-user ledger row in the global total but not against any user", () => {
    const u = buildAdminUsage({
      ...base(),
      renders: [],
      events: [],
      ledger: [{ user_id: null, kind: "fal", cost_usd: 0.99, created_at: "2026-06-23T01:00:00Z" }],
    });
    expect(u.today.falCost).toBeCloseTo(0.99, 5); // counted in the global total
    expect(u.today.perUser).toHaveLength(0); // but not attributed to any user
  });

  it("shows ledger spend even when render_versions rows were deleted (tamper-resistant)", () => {
    const u = buildAdminUsage({
      ...base(),
      renders: [], // user wiped their render rows
      events: [],
      ledger: [{ user_id: "alice", kind: "fal", cost_usd: 0.45, created_at: "2026-06-23T01:00:00Z" }],
    });
    expect(u.today.total).toBeCloseTo(0.45, 5);
    expect(u.today.perUser[0]).toMatchObject({ userId: "alice", renders: 0 });
    expect(u.today.perUser[0].spend).toBeCloseTo(0.45, 5);
  });
});

// Since PR #37 a completed 4K enhance endorses the source draft, so it is a second, stronger
// funnel step than approval — and the one that distinguishes "liked it" from "paid to keep it".
describe("funnel: 4K enhance", () => {
  it("counts users who completed a 4K enhance", () => {
    const u = buildAdminUsage({
      ...base(),
      renders: [{ project_id: "pa", cost_usd: 0.15, created_at: "2026-06-22T01:00:00Z", status: "approved" }],
      events: [
        { user_id: "alice", type: "generate_done", payload: { action: "enhance" }, created_at: "2026-06-22T02:00:00Z" },
        { user_id: "alice", type: "generate_done", payload: { action: "enhance" }, created_at: "2026-06-22T03:00:00Z" },
      ],
      ledger: [],
    });
    expect(u.last30.funnel.enhancedRender).toBe(1); // unique users, not events
  });

  it("does not count an ordinary generation as an enhance", () => {
    const u = buildAdminUsage({
      ...base(),
      renders: [],
      events: [{ user_id: "alice", type: "generate_done", payload: {}, created_at: "2026-06-22T02:00:00Z" }],
      ledger: [],
    });
    expect(u.last30.funnel.enhancedRender).toBe(0);
  });

  it("is zero when nobody has enhanced", () => {
    expect(buildAdminUsage({ ...base(), renders: [], events: [], ledger: [] }).last30.funnel.enhancedRender).toBe(0);
  });
});
