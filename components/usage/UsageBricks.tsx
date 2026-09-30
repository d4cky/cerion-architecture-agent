import type { UsageState } from "@/lib/usage/status";

/**
 * Remaining credits as a row of tiles — the brick motif from the Cerion mark, not a generic bar.
 * Lit tiles are what's left; spent tiles go quiet. Purely presentational.
 */
export function UsageBricks({
  remainingFraction,
  state,
  count = 10,
  className = "",
}: {
  /** 0..1, or null when uncapped (all tiles lit, neutral). */
  remainingFraction: number | null;
  state: UsageState;
  count?: number;
  className?: string;
}) {
  const lit = remainingFraction === null ? count : Math.ceil(Math.max(0, Math.min(1, remainingFraction)) * count);
  const litClass =
    state === "low"
      ? "bg-amber-500"
      : state === "uncapped"
        ? "bg-cerion-ink/70 dark:bg-neutral-300"
        : "bg-cerion-accent";
  return (
    <span className={`inline-flex items-center gap-[2px] ${className}`} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={`h-2 w-[5px] rounded-[1px] transition-colors duration-500 ${
            i < lit ? litClass : "bg-neutral-300/70 dark:bg-neutral-700"
          }`}
          style={{ transitionDelay: `${i * 25}ms` }}
        />
      ))}
    </span>
  );
}

export function remainingFraction(s: { credits: { limit: number | null; remaining: number | null } }): number | null {
  const { limit, remaining } = s.credits;
  if (limit === null || remaining === null) return null;
  if (limit <= 0) return 0;
  return remaining / limit;
}
