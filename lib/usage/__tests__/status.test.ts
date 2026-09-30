import { describe, it, expect } from "vitest";
import {
  buildUsageStatus,
  canAfford,
  canRunIncluded,
  formatReset,
  includedLeftNow,
  includedPriceNote,
  meteredCost,
  isSpendRefusal,
  usageCopy,
  usageState,
  type UsageInputs,
} from "@/lib/usage/status";

const RESET = "2026-10-01T00:00:00.000Z";
const base: UsageInputs = {
  tier: "trial",
  approved: true,
  spentUsd: 0,
  capUsd: 0.5,
  tierCapUsd: 0.5,
  selfCapUsd: null,
  resetsAt: RESET,
  globalCapUsd: 10,
  globalSpentUsd: 1,
  source: "ledger",
};
const build = (over: Partial<UsageInputs> = {}) => buildUsageStatus({ ...base, ...over }, 0.03);

describe("buildUsageStatus", () => {
  it("reports remaining and renders left for a fresh day", () => {
    const s = build();
    expect(s).toMatchObject({ spentUsd: 0, capUsd: 0.5, remainingUsd: 0.5, rendersLeft: 16, state: "ok" });
    expect(s.planLabel).toBe("Trial");
  });

  it("keeps the legacy field names in step", () => {
    const s = build({ spentUsd: 0.1 });
    expect(s.todaySpend).toBe(s.spentUsd);
    expect(s.cap).toBe(s.capUsd);
    expect(s.remaining).toBe(s.remainingUsd);
  });

  it("uses the database label when there is one", () => {
    expect(build({ tier: "paid", planLabel: "Studio Pro", capUsd: 5, tierCapUsd: 5 }).planLabel).toBe("Studio Pro");
  });

  it("is 'low' under 20% left", () => {
    expect(build({ spentUsd: 0.41 }).state).toBe("low");
    expect(build({ spentUsd: 0.39 }).state).toBe("ok");
  });

  it("is 'exhausted' at exactly zero left", () => {
    const s = build({ spentUsd: 0.5 });
    expect(s).toMatchObject({ state: "exhausted", remainingUsd: 0, rendersLeft: 0 });
  });

  it("is 'exhausted' when what's left can't buy the cheapest render", () => {
    expect(build({ spentUsd: 0.48 }).state).toBe("exhausted");
  });

  it("never reports negative remaining (tier lowered mid-day, post-hoc AI spend)", () => {
    const s = build({ spentUsd: 0.62 });
    expect(s.remainingUsd).toBe(0);
    expect(s.rendersLeft).toBe(0);
    expect(s.state).toBe("exhausted");
  });

  it("does not let float noise flip a boundary (0.1 + 0.2 + 0.2 = 0.5)", () => {
    expect(build({ spentUsd: 0.1 + 0.2 + 0.2 }).remainingUsd).toBe(0);
  });

  it("is 'paused' when the user set their own limit to $0", () => {
    expect(build({ selfCapUsd: 0, capUsd: 0 }).state).toBe("paused");
  });

  it("is 'uncapped' for admins", () => {
    const s = build({ tier: "admin", capUsd: null, tierCapUsd: null, spentUsd: 42 });
    expect(s).toMatchObject({ state: "uncapped", remainingUsd: null, rendersLeft: null });
  });

  it("reports the global backstop before anything else", () => {
    expect(build({ globalSpentUsd: 9.99 }).state).toBe("global_paused");
    expect(build({ tier: "admin", capUsd: null, globalSpentUsd: 10 }).state).toBe("global_paused");
  });
});

describe("usageState", () => {
  it("treats no global cap as no backstop", () => {
    expect(usageState({ spentUsd: 0, capUsd: 1, selfCapUsd: null, globalCapUsd: null, globalSpentUsd: 1e9 })).toBe("ok");
  });
});

describe("canAfford mirrors spend_reserve's admission rule", () => {
  it("admits a request that lands exactly on the cap", () => {
    expect(canAfford(build({ spentUsd: 0.35 }), 0.15)).toBe(true);
  });
  it("refuses one that would cross it", () => {
    expect(canAfford(build({ spentUsd: 0.36 }), 0.15)).toBe(false);
  });
  it("refuses even a free request with nothing left", () => {
    expect(canAfford(build({ spentUsd: 0.5 }), 0)).toBe(false);
  });
  it("admits anything when uncapped, nothing when paused", () => {
    expect(canAfford(build({ tier: "admin", capUsd: null }), 100)).toBe(true);
    expect(canAfford(build({ selfCapUsd: 0, capUsd: 0 }), 0.01)).toBe(false);
  });
});

describe("usageCopy", () => {
  const now = new Date("2026-09-30T12:00:00.000Z");

  it("offers to raise the limit when the user's own limit is what stopped them", () => {
    const s = build({ selfCapUsd: 0.2, capUsd: 0.2, spentUsd: 0.2 });
    expect(usageCopy(s, now).action?.kind).toBe("raise_limit");
  });

  it("offers to request more when the plan ceiling is what stopped them", () => {
    expect(usageCopy(build({ spentUsd: 0.5 }), now).action?.kind).toBe("request_more");
  });

  it("describes the global pause without blaming the user", () => {
    expect(usageCopy(build({ globalSpentUsd: 10 }), now).headline).toMatch(/everyone/);
  });

  it("formats the reset in the viewer's local time", () => {
    expect(formatReset(RESET, now, "en-US")).toMatch(/^(today|tomorrow) at /);
  });
});

describe("isSpendRefusal", () => {
  it("recognises the proxy's 402 body", () => {
    expect(isSpendRefusal({ error: "spend_cap_exceeded_per_user", spent: 0.5, cap: 0.5, cost: 0.15 })).toBe(true);
    expect(isSpendRefusal({ error: "rate_limited" })).toBe(false);
    expect(isSpendRefusal(null)).toBe(false);
  });
});

describe("plan-included tools", () => {
  const base = {
    tier: "trial" as const,
    approved: true,
    spentUsd: 0.5,
    capUsd: 0.5,
    tierCapUsd: 0.5,
    selfCapUsd: null,
    resetsAt: "2026-10-01T00:00:00Z",
    globalCapUsd: 10,
    globalSpentUsd: 1,
    source: "ledger" as const,
  };

  it("reports the allowance, and none at all before 0035", () => {
    expect(buildUsageStatus({ ...base, includedUsed: 1, includedLimit: 3 }).included).toEqual({ used: 1, limit: 3, remaining: 2 });
    expect(buildUsageStatus({ ...base, includedUsed: 5, includedLimit: null }).included).toEqual({ used: 5, limit: null, remaining: null });
    expect(buildUsageStatus(base).included).toEqual({ used: 0, limit: 0, remaining: 0 });
  });

  it("a spent budget doesn't stop included tools; the service-wide backstop does", () => {
    const s = buildUsageStatus({ ...base, includedUsed: 1, includedLimit: 3 });
    expect(s.state).toBe("exhausted");
    expect(canRunIncluded(s)).toBe(true);
    expect(canRunIncluded({ ...s, state: "global_paused" })).toBe(false);
    expect(canRunIncluded({ ...s, included: { used: 3, limit: 3, remaining: 0 } })).toBe(false);
  });

  it("prices a batch the way the server books it: free while the allowance lasts", () => {
    const cost = (id: string) => ({ "structural-lines": 0.05, "enhance-4k": 0.12, "nano-banana-pro": 0.15 })[id] ?? 0;
    expect(meteredCost(["structural-lines", "nano-banana-pro"], 3, cost)).toBe(0.15);
    expect(meteredCost(["structural-lines", "structural-lines", "structural-lines"], 2, cost)).toBe(0.05);
    expect(meteredCost(["enhance-4k"], null, cost)).toBe(0);
    expect(meteredCost(["enhance-4k"], 0, cost)).toBe(0.12);
  });

  it("says what an included tool costs this user right now", () => {
    expect(includedPriceNote(null, 0.12)).toBe("Included in your plan");
    expect(includedPriceNote(2, 0.12)).toBe("Included in your plan · 2 left today");
    expect(includedPriceNote(0, 0.12)).toBe("$0.12 — today's included runs are used");
    expect(includedLeftNow(undefined)).toBe(0);
  });
});
