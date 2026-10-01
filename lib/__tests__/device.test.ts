import { describe, it, expect } from "vitest";
import { isPhoneUserAgent } from "@/lib/device";

const UA = {
  iPhone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  androidPhone: "Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36",
  zaloInApp: "Mozilla/5.0 (Linux; Android 14; 23021RAA2Y Build/UKQ1.230804.001) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/137.0.0.0 Mobile Safari/537.36 Zalo android/12100621",
  firefoxPhone: "Mozilla/5.0 (Android 15; Mobile; rv:139.0) Gecko/139.0 Firefox/139.0",
  iPadMobileMode: "Mozilla/5.0 (iPad; CPU OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  iPadDesktopMode: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  androidTablet: "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
  firefoxTablet: "Mozilla/5.0 (Android 14; Tablet; rv:139.0) Gecko/139.0 Firefox/139.0",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
};

describe("isPhoneUserAgent", () => {
  it("recognises phones, in-app browsers included", () => {
    for (const ua of [UA.iPhone, UA.androidPhone, UA.zaloInApp, UA.firefoxPhone]) expect(isPhoneUserAgent(ua)).toBe(true);
  });

  it("leaves tablets and computers on the full site", () => {
    for (const ua of [UA.iPadMobileMode, UA.iPadDesktopMode, UA.androidTablet, UA.firefoxTablet, UA.windows]) {
      expect(isPhoneUserAgent(ua)).toBe(false);
    }
  });

  it("treats an unknown client as a computer", () => {
    expect(isPhoneUserAgent(null)).toBe(false);
    expect(isPhoneUserAgent("")).toBe(false);
    expect(isPhoneUserAgent("curl/8.5.0")).toBe(false);
  });
});
