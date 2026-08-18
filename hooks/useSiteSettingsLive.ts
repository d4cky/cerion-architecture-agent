"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { SiteSettings } from "@/lib/site/settings";

/**
 * Live-updates site_settings in an already-open tab via Supabase Realtime, so an operator
 * flipping maintenance mode or the announcement banner in cerion-hub reaches open sessions
 * without waiting for the next navigation. If Realtime never connects, the tab simply keeps
 * showing `initial` (the server-rendered value) — degrades to today's per-navigation-only
 * behavior rather than breaking.
 */
export function useSiteSettingsLive(initial: SiteSettings): SiteSettings {
  const [site, setSite] = useState(initial);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("site_settings_changes")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "site_settings" },
        (payload: { new: Partial<SiteSettings> }) => setSite((prev) => ({ ...prev, ...payload.new })),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  return site;
}
