import { createClient } from "@/lib/supabase/server";

// Global site controls, written by the operator console (cerion-hub) and read here on app entry.
// Mirrors the `site_settings` / `feature_flags` tables from migration 0025_site_controls.sql.

export type BannerLevel = "info" | "warning" | "critical";

export interface SiteSettings {
  maintenance_mode: boolean;
  maintenance_message: string | null;
  signups_open: boolean;
  /** New accounts go straight in (true) or wait on the waitlist (false). Added in 0029. */
  auto_approve_signups: boolean;
  banner_message: string | null;
  banner_level: BannerLevel;
}

// FAIL-OPEN defaults: if the table is missing (migration not applied yet) or the read throws,
// the app must keep working as if nothing is toggled — never take the whole product offline by
// accident. The kill-switch simply has no effect until the row exists.
const FALLBACK: SiteSettings = {
  maintenance_mode: false,
  maintenance_message: null,
  signups_open: true,
  auto_approve_signups: false,
  banner_message: null,
  banner_level: "info",
};

/** Read the single global site-settings row (RLS allows public SELECT). Always resolves. */
export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("site_settings")
      // "*" so a column a migration hasn't added yet can't fail the read (and drop maintenance mode).
      .select("*")
      .eq("id", true)
      .maybeSingle();
    if (!data) return FALLBACK;
    const row = data as Partial<SiteSettings>;
    return {
      maintenance_mode: row.maintenance_mode ?? FALLBACK.maintenance_mode,
      maintenance_message: row.maintenance_message ?? FALLBACK.maintenance_message,
      signups_open: row.signups_open ?? FALLBACK.signups_open,
      auto_approve_signups: row.auto_approve_signups ?? FALLBACK.auto_approve_signups,
      banner_message: row.banner_message ?? FALLBACK.banner_message,
      banner_level: row.banner_level ?? FALLBACK.banner_level,
    };
  } catch {
    return FALLBACK;
  }
}

/** Read all feature flags as a { key: enabled } map. Always resolves (empty map on failure). */
export async function getFeatureFlags(): Promise<Record<string, boolean>> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.from("feature_flags").select("key, enabled");
    const map: Record<string, boolean> = {};
    for (const f of (data ?? []) as { key: string; enabled: boolean }[]) map[f.key] = f.enabled;
    return map;
  } catch {
    return {};
  }
}
