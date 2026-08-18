"use client";

import { useSiteSettingsLive } from "@/hooks/useSiteSettingsLive";
import { resolveBannerState } from "@/lib/site/bannerState";
import type { BannerLevel, SiteSettings } from "@/lib/site/settings";

// Banner colour by severity — matches the operator console's level options.
const BANNER_CLASS: Record<BannerLevel, string> = {
  info: "bg-cerion-accent/10 text-cerion-accent border-cerion-accent/25",
  warning: "bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-900",
  critical: "bg-red-50 text-red-800 border-red-200 dark:bg-red-950 dark:text-red-300 dark:border-red-900",
};

/** Live announcement/maintenance banner. `initial` is the server-rendered value at page load. */
export function SiteBanner({ initial, isStaff }: { initial: SiteSettings; isStaff: boolean }) {
  const site = useSiteSettingsLive(initial);
  const banner = resolveBannerState(site, isStaff);
  if (!banner) return null;
  return (
    <div className={`border-b px-4 py-2 text-center text-sm font-medium ${BANNER_CLASS[banner.level]}`}>
      {banner.text}
    </div>
  );
}
