import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  FOUNDING_OFFER,
  LAUNCH_PLAN_CHOICES,
  PAYER_IDS,
  PLAN_INTEREST_IDS,
  accessMode,
  formatVnd,
  foundingOfferLine,
  launchPrice,
  navCta,
  primaryCta,
} from "@/lib/landing/launch";

describe("accessMode", () => {
  it("follows the Hub's two switches", () => {
    expect(accessMode({ signupsOpen: true, autoApprove: true })).toBe("open");
    expect(accessMode({ signupsOpen: true, autoApprove: false })).toBe("waitlist");
    expect(accessMode({ signupsOpen: false, autoApprove: true })).toBe("closed");
    expect(accessMode({ signupsOpen: false, autoApprove: false })).toBe("closed");
  });

  it("names the button after what happens next", () => {
    expect(primaryCta("waitlist")).toBe("Join the waitlist");
    expect(navCta("waitlist")).toBe("Join waitlist");
    expect(primaryCta("open")).toBe("Get started");
    expect(navCta("open")).toBe("Sign up");
  });
});

describe("the founding offer", () => {
  it("says the same numbers everywhere", () => {
    const line = foundingOfferLine();
    expect(line).toContain(`first ${FOUNDING_OFFER.members} members`);
    expect(line).toContain(`${FOUNDING_OFFER.percentOff}% off`);
    expect(line).toContain(`${FOUNDING_OFFER.months} months`);
  });
});

describe("the launch-plan question", () => {
  it("offers every answer the database accepts, and only those", () => {
    const sql = readFileSync("supabase/migrations/0037_waitlist_interest.sql", "utf8");
    const allowed = (column: string) => {
      const m = sql.match(new RegExp(`${column} IN \\(([^)]*)\\)`));
      return m ? m[1].split(",").map((v) => v.trim().replace(/'/g, "")) : [];
    };
    expect(allowed("plan_interest")).toEqual([...PLAN_INTEREST_IDS]);
    expect(allowed("payer")).toEqual([...PAYER_IDS]);
    expect(LAUNCH_PLAN_CHOICES.map((c) => c.id)).toEqual([...PLAN_INTEREST_IDS]);
  });

  it("shows planned prices in dollars and dong", () => {
    expect(formatVnd(199_000)).toBe("199.000₫");
    expect(formatVnd(1_990_000)).toBe("1.990.000₫");
    const solo = LAUNCH_PLAN_CHOICES.find((c) => c.id === "solo")!;
    expect(launchPrice(solo)).toBe("$9 · 199.000₫ a month");
    expect(launchPrice(LAUNCH_PLAN_CHOICES.find((c) => c.id === "team")!)).toBe("$19 · 499.000₫ a seat a month");
    expect(launchPrice(LAUNCH_PLAN_CHOICES.find((c) => c.id === "unsure")!)).toBeNull();
  });
});
