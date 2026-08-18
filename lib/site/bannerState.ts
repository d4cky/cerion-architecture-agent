import type { BannerLevel, SiteSettings } from "./settings";

export interface BannerState {
  visible: true;
  text: string;
  level: BannerLevel;
}

const MAINTENANCE_FALLBACK_MESSAGE = "This app is undergoing scheduled maintenance.";

/**
 * What the layout's live banner should show. Maintenance mode only applies to non-staff — staff
 * bypass the maintenance redirect (see app/(app)/layout.tsx), so it shouldn't hijack their banner
 * slot either. Falls through to the regular announcement banner otherwise.
 */
export function resolveBannerState(site: SiteSettings, isStaff: boolean): BannerState | null {
  if (site.maintenance_mode && !isStaff) {
    return { visible: true, text: site.maintenance_message?.trim() || MAINTENANCE_FALLBACK_MESSAGE, level: "critical" };
  }
  if (site.banner_message?.trim()) {
    return { visible: true, text: site.banner_message, level: site.banner_level };
  }
  return null;
}
