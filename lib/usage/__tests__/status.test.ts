import { describe, it, expect } from "vitest";
import {
  CHEAPEST_RUN_CREDITS,
  buildUsageStatus,
  canAfford,
  canRunIncluded,
  formatCredits,
  formatRefill,
  formatReset,
  includedLeftNow,
  includedPriceNote,
  isSpendRefusal,
  meteredCredits,
  usageCopy,
  usageState,
  type UsageInputs,
} from "@/lib/usage/status";

const DAY_RESET = "2026-10-01T00:00:00.000Z";
const MONTH_RESET = "2026-10-01T00:00:00.000Z";
const studio: UsageInputs = {
  tier: "paid",
  approved: true,
  creditsUsed: 0,
  creditsLimit: 600,
  creditPeriod: "month",
  creditsResetsAt: MONTH_RESET,
  dayResetsAt: DAY_RESET,
  globalCapUsd: 10,
  globalSpentUsd: 1,
  cheapestRunUsd: 0.03,
  source: "ledger",
};
const trial: UsageInputs = { ...studio, tier: "trial", creditsLimit: 500, creditPeriod: "once", creditsResetsAt: null };
const build = (over: Partial<UsageInputs> = {}, base = studio) => buildUsageStatus({ ...base, ...over });

describe("buildUsageStatus", () => {
  it("reports credits left and draft renders left", () => {
    const s = build({ creditsUsed: 150 });
    expect(s.credits).toEqual({ used: 150, limit: 600, remaining: 450, period: "month", resetsAt: MONTH_RESET });
    expect(s.rendersLeft).toBe(Math.floor(450 / CHEAPEST_RUN_CREDITS));
    expect(s).toMatchObject({ state: "ok", planLabel: "Studio" });
  });

  it("never exposes dollars to the browser", () => {
    expect(JSON.stringify(build({ creditsUsed: 10 }))).not.toMatch(/usd|cost|spent|cap/i);
  });

  it("uses the database label when there is one", () => {
    expect(build({ planLabel: "Studio Pro" }).planLabel).toBe("Studio Pro");
  });

  it("is 'low' under 20% left", () => {
    expect(build({ creditsUsed: 481 }).state).toBe("low");
    expect(build({ creditsUsed: 479 }).state).toBe("ok");
  });

  it("is 'exhausted' at zero, or when what's left can't buy the cheapest render", () => {
    expect(build({ creditsUsed: 600 })).toMatchObject({ state: "exhausted", rendersLeft: 0 });
    expect(build({ creditsUsed: 600 - CHEAPEST_RUN_CREDITS + 1 }).state).toBe("exhausted");
  });

  it("never reports negative credits (a plan lowered mid-month)", () => {
    const s = build({ creditsUsed: 700 });
    expect(s.credits.remaining).toBe(0);
    expect(s.state).toBe("exhausted");
  });

  it("is 'uncapped' for operators", () => {
    expect(build({ tier: "admin", creditsLimit: null, creditsUsed: 99999 })).toMatchObject({
      state: "uncapped",
      rendersLeft: null,
      credits: { remaining: null },
    });
  });

  it("reports the service-wide backstop before anything else", () => {
    expect(build({ globalSpentUsd: 9.99 }).state).toBe("global_paused");
    expect(build({ tier: "admin", creditsLimit: null, globalSpentUsd: 10 }).state).toBe("global_paused");
  });

  it("a trial's credits never refill", () => {
    const s = build({}, trial);
    expect(s.credits).toMatchObject({ limit: 500, period: "once", resetsAt: null });
  });
});

describe("usageState", () => {
  it("treats no global cap as no backstop", () => {
    expect(usageState({ creditsUsed: 0, creditsLimit: 10, globalCapUsd: null, globalSpentUsd: 1e9 })).toBe("ok");
  });
});

describe("canAfford mirrors spend_reserve_credits", () => {
  it("admits a run that lands exactly on the grant", () => {
    expect(canAfford(build({ creditsUsed: 585 }), 15)).toBe(true);
  });
  it("refuses one that would cross it", () => {
    expect(canAfford(build({ creditsUsed: 586 }), 15)).toBe(false);
  });
  it("refuses even a free run with nothing left", () => {
    expect(canAfford(build({ creditsUsed: 600 }), 0)).toBe(false);
  });
  it("admits anything when unlimited, nothing during a service-wide pause", () => {
    expect(canAfford(build({ tier: "admin", creditsLimit: null }), 10_000)).toBe(true);
    expect(canAfford(build({ globalSpentUsd: 10 }), 1)).toBe(false);
  });
});

describe("usageCopy", () => {
  const now = new Date("2026-09-30T12:00:00.000Z");

  it("offers the upgrade when the trial's credits are gone", () => {
    const copy = usageCopy(build({ creditsUsed: 500 }, trial), now);
    expect(copy.headline).toMatch(/free credits are used up/);
    expect(copy.action).toEqual({ kind: "request_more", label: "Upgrade to Studio" });
  });

  it("says when a monthly plan refills", () => {
    const copy = usageCopy(build({ creditsUsed: 600 }), now);
    expect(copy.detail).toBe("Your credits refill on 1 Oct.");
    expect(copy.action?.kind).toBe("request_more");
  });

  it("describes the service-wide pause without blaming the user", () => {
    expect(usageCopy(build({ globalSpentUsd: 10 }), now).headline).toMatch(/everyone/);
  });

  it("speaks credits, never dollars", () => {
    for (const s of [build({ creditsUsed: 100 }), build({ creditsUsed: 590 }), build({}, trial)]) {
      const c = usageCopy(s, now);
      expect(`${c.headline} ${c.detail}`).not.toMatch(/\$/);
    }
  });

  it("formats a daily reset in the viewer's local time and a monthly refill as a date", () => {
    expect(formatReset(DAY_RESET, now, "en-US")).toMatch(/^(today|tomorrow) at /);
    expect(formatRefill(build().credits, now)).toBe("on 1 Oct");
    expect(formatRefill(build({}, trial).credits, now)).toBeNull();
  });

  it("counts credits in words", () => {
    expect(formatCredits(1)).toBe("1 credit");
    expect(formatCredits(1200)).toBe("1,200 credits");
  });
});

describe("isSpendRefusal", () => {
  it("recognises the gateway's 402 bodies", () => {
    expect(isSpendRefusal({ error: "credits_exhausted", used: 600, limit: 600, credits: 15, resetsAt: null })).toBe(true);
    expect(isSpendRefusal({ error: "spend_cap_exceeded_global", resetsAt: null })).toBe(true);
    expect(isSpendRefusal({ error: "rate_limited" })).toBe(false);
    expect(isSpendRefusal(null)).toBe(false);
  });
});

describe("plan-included tools", () => {
  it("reports the allowance, and none at all before 0035", () => {
    expect(build({ includedUsed: 1, includedLimit: 3 }).included).toEqual({ used: 1, limit: 3, remaining: 2 });
    expect(build({ includedUsed: 5, includedLimit: null }).included).toEqual({ used: 5, limit: null, remaining: null });
    expect(build().included).toEqual({ used: 0, limit: 0, remaining: 0 });
  });

  it("used-up credits don't stop included tools; the service-wide backstop does", () => {
    const s = build({ creditsUsed: 600, includedUsed: 1, includedLimit: 3 });
    expect(s.state).toBe("exhausted");
    expect(canRunIncluded(s)).toBe(true);
    expect(canRunIncluded({ ...s, state: "global_paused" })).toBe(false);
    expect(canRunIncluded({ ...s, included: { used: 3, limit: 3, remaining: 0 } })).toBe(false);
  });

  it("prices a batch the way the server books it: free while the allowance lasts", () => {
    expect(meteredCredits(["structural-lines", "nano-banana-pro"], 3)).toBe(15);
    expect(meteredCredits(["structural-lines", "structural-lines", "structural-lines"], 2)).toBe(5);
    expect(meteredCredits(["enhance-4k"], null)).toBe(0);
    expect(meteredCredits(["enhance-4k"], 0)).toBe(12);
  });

  it("says what an included tool costs this user right now", () => {
    expect(includedPriceNote(null, 12)).toBe("Included in your plan");
    expect(includedPriceNote(2, 12)).toBe("Included in your plan · 2 left today");
    expect(includedPriceNote(0, 12)).toBe("12 credits — today's included runs are used");
    expect(includedLeftNow(undefined)).toBe(0);
  });
});
