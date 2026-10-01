import { describe, it, expect } from "vitest";
import { resolveBannerState } from "../bannerState";
import type { SiteSettings } from "../settings";

const base: SiteSettings = {
  maintenance_mode: false,
  maintenance_message: null,
  signups_open: true,
  auto_approve_signups: false,
  banner_message: null,
  banner_level: "info",
};

describe("resolveBannerState", () => {
  it("returns null when there is nothing to show", () => {
    expect(resolveBannerState(base, false)).toBeNull();
  });

  it("surfaces the announcement banner when set", () => {
    const site = { ...base, banner_message: "New feature!", banner_level: "info" as const };
    expect(resolveBannerState(site, false)).toEqual({
      visible: true,
      text: "New feature!",
      level: "info",
    });
  });

  it("surfaces the maintenance message as critical for a non-staff viewer", () => {
    const site = { ...base, maintenance_mode: true, maintenance_message: "Down 3-4pm UTC" };
    expect(resolveBannerState(site, false)).toEqual({
      visible: true,
      text: "Down 3-4pm UTC",
      level: "critical",
    });
  });

  it("falls back to a generic message when maintenance_message is unset", () => {
    const site = { ...base, maintenance_mode: true, maintenance_message: null };
    const result = resolveBannerState(site, false);
    expect(result?.visible).toBe(true);
    expect(result?.level).toBe("critical");
    expect(result?.text.length).toBeGreaterThan(0);
  });

  it("maintenance mode does not override the banner for staff, who bypass it", () => {
    const site = { ...base, maintenance_mode: true, maintenance_message: "Down 3-4pm UTC" };
    expect(resolveBannerState(site, true)).toBeNull();
  });

  it("staff still see the regular announcement banner during maintenance", () => {
    const site = {
      ...base,
      maintenance_mode: true,
      maintenance_message: "Down 3-4pm UTC",
      banner_message: "Heads up",
      banner_level: "warning" as const,
    };
    expect(resolveBannerState(site, true)).toEqual({
      visible: true,
      text: "Heads up",
      level: "warning",
    });
  });
});
