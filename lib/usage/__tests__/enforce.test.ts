import { describe, it, expect, afterEach } from "vitest";
import { evaluateSpend } from "@/lib/usage/enforce";

const ENV = { ...process.env };
afterEach(() => {
  process.env = { ...ENV };
});

describe("evaluateSpend", () => {
  it("allows a trial user under both caps", () => {
    process.env.DAILY_SPEND_CAP_PER_USER_USD = "0.5";
    process.env.DAILY_SPEND_CAP_GLOBAL_USD = "10";
    const d = evaluateSpend({ tier: "trial", profileCap: null, userSpent: 0.2, globalSpent: 1 });
    expect(d.ok).toBe(true);
  });

  it("rejects per-user when at/over the trial cap", () => {
    process.env.DAILY_SPEND_CAP_PER_USER_USD = "0.5";
    process.env.DAILY_SPEND_CAP_GLOBAL_USD = "10";
    const d = evaluateSpend({ tier: "trial", profileCap: null, userSpent: 0.5, globalSpent: 1 });
    expect(d.ok).toBe(false);
    if (!d.ok) {
      expect(d.reason).toBe("spend_cap_exceeded_per_user");
      expect(d.cap).toBe(0.5);
      expect(d.spent).toBe(0.5);
    }
  });

  it("global backstop rejects even a paid user under their own cap", () => {
    process.env.DAILY_SPEND_CAP_PAID_USD = "5";
    process.env.DAILY_SPEND_CAP_GLOBAL_USD = "10";
    const d = evaluateSpend({ tier: "paid", profileCap: null, userSpent: 1, globalSpent: 10 });
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.reason).toBe("spend_cap_exceeded_global");
  });

  it("global is checked before per-user (operator protection wins)", () => {
    process.env.DAILY_SPEND_CAP_PER_USER_USD = "0.5";
    process.env.DAILY_SPEND_CAP_GLOBAL_USD = "10";
    // both exceeded → global reason reported
    const d = evaluateSpend({ tier: "trial", profileCap: null, userSpent: 5, globalSpent: 11 });
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.reason).toBe("spend_cap_exceeded_global");
  });

  it("admin is never per-user capped but still subject to the global backstop", () => {
    process.env.DAILY_SPEND_CAP_GLOBAL_USD = "10";
    expect(evaluateSpend({ tier: "admin", profileCap: null, userSpent: 9999, globalSpent: 1 }).ok).toBe(true);
    expect(evaluateSpend({ tier: "admin", profileCap: null, userSpent: 0, globalSpent: 10 }).ok).toBe(false);
  });
});
