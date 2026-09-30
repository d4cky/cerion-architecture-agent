// Shared "renders · spend" tooltip used by the usage heatmap and the insights daily chart so
// both read identically: an uppercase muted date over a bold render count and accent spend.

/** Format a YYYY-MM-DD key as e.g. "Sun, Jun 14, 2026" (UTC, locale-aware month/weekday). */
export function fmtUsageDay(iso: string): string {
  return new Date(iso + "T00:00:00Z").toLocaleDateString(undefined, {
    weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
}

export function UsageTipContent({ date, renders, credits }: { date: string; renders: number; credits?: number }) {
  return (
    <>
      <p className="text-[9px] font-medium uppercase tracking-wide text-white/55">{date}</p>
      <p className="mt-0.5 text-xs font-semibold tabular-nums">
        {renders} render{renders === 1 ? "" : "s"}
        {credits !== undefined && credits > 0 && (
          <>
            <span className="mx-1 text-white/30">·</span>
            <span className="text-cerion-accent">{Math.round(credits).toLocaleString("en-US")} credits</span>
          </>
        )}
      </p>
    </>
  );
}

/** Tailwind classes for the dark tooltip card chrome (positioning is left to the caller). */
export const USAGE_TIP_CARD =
  "rounded-lg bg-cerion-ink px-2.5 py-1.5 text-white shadow-lg ring-1 ring-black/10";
