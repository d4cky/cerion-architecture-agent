"use client";

import { useQuery, type QueryClient } from "@tanstack/react-query";
import type { UsageStatus } from "@/lib/usage/status";

/**
 * Today's usage for the signed-in user — the one client-side copy of GET /api/spend. Every usage
 * surface reads this query, so the header meter, the studio, the dashboard and the account page
 * can't disagree. The server is authoritative: nothing here is computed locally, and the query is
 * refreshed right after every generation (see invalidateUsage) rather than on a timer alone.
 */
export const USAGE_QUERY_KEY = ["spend"] as const;

async function fetchUsage(): Promise<UsageStatus> {
  const res = await fetch("/api/spend", { cache: "no-store" });
  if (!res.ok) throw new Error(`usage ${res.status}`);
  return (await res.json()) as UsageStatus;
}

export function useUsageStatus(opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: USAGE_QUERY_KEY,
    queryFn: fetchUsage,
    enabled: opts.enabled ?? true,
    staleTime: 15_000,
    // Refresh when the user comes back to the tab (a teammate, the Hub or the reset may have
    // changed it) and once a minute while visible; React Query pauses intervals in hidden tabs.
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
    retry: 2,
  });
}

/** Call after anything that may have spent (a generation attempt, success or failure). */
export function invalidateUsage(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: USAGE_QUERY_KEY });
}

/** States in which no generation can be admitted right now. */
export function isGenerationBlocked(status: UsageStatus | undefined): boolean {
  return !!status && (status.state === "exhausted" || status.state === "paused" || status.state === "global_paused");
}
