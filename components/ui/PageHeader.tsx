import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Standard page header used across every main page: a "Studio / X" breadcrumb, a Bitcount
 * display title with the brand accent bar, a muted description, and an optional actions slot
 * aligned to the right. Mirrors the Collaboration page design.
 */
export function PageHeader({
  title,
  description,
  actions,
  current,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** Breadcrumb label for the current page (defaults to `title`). */
  current?: string;
}) {
  return (
    <div className="mb-6">
      <div className="mb-3 flex items-center gap-2 text-sm text-neutral-400">
        <Link href="/dashboard" className="hover:text-neutral-700 dark:hover:text-neutral-200">Studio</Link>
        <span>/</span>
        <span className="text-neutral-600 dark:text-neutral-300">{current ?? title}</span>
      </div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="flex items-center gap-3 text-3xl tracking-tight">
            <span className="h-7 w-1.5 shrink-0 rounded-sm bg-cerion-accent" aria-hidden />
            <span className="font-display">{title}</span>
          </h1>
          {description && <p className="mt-2 max-w-xl text-sm text-neutral-500">{description}</p>}
        </div>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>
    </div>
  );
}
