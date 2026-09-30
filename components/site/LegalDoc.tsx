/**
 * Layout for every legal document: title and date, an "in short" summary in plain language, a
 * table of contents (sticky beside the text on desktop, a collapsible list on phones) and
 * numbered, linkable sections. Server-rendered; the section bodies are ordinary JSX styled by
 * `.legal-prose` (app/globals.css).
 */
export interface LegalSection {
  id: string;
  title: string;
  body: React.ReactNode;
}

function Toc({ sections }: { sections: LegalSection[] }) {
  return (
    <ol className="space-y-0.5 text-sm">
      {sections.map((s, i) => (
        <li key={s.id}>
          <a href={`#${s.id}`} className="flex gap-3 rounded-md py-1.5 text-white/55 transition-colors hover:text-cerion-paper">
            <span className="w-5 shrink-0 font-display text-[11px] leading-5 text-white/30">{String(i + 1).padStart(2, "0")}</span>
            <span>{s.title}</span>
          </a>
        </li>
      ))}
    </ol>
  );
}

export function LegalDoc({
  title,
  updated,
  intro,
  summary,
  sections,
}: {
  title: string;
  updated: string;
  intro?: React.ReactNode;
  /** Plain-language key points, shown above the full text. Not a substitute for it. */
  summary?: React.ReactNode[];
  sections: LegalSection[];
}) {
  return (
    <article className="mx-auto max-w-[1200px] px-5 pb-24 pt-12 sm:px-8 sm:pt-20">
      <header className="max-w-3xl">
        <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">
          <a href="/legal" className="hover:underline">
            Legal
          </a>
        </p>
        <h1 className="mt-3 text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.02em] sm:text-5xl">{title}</h1>
        <p className="mt-3 text-sm text-white/45">Last updated {updated}</p>
        {intro && <div className="mt-6 text-base leading-relaxed text-white/70 sm:text-lg">{intro}</div>}
      </header>

      {summary && summary.length > 0 && (
        <aside aria-label="In short" className="mt-10 max-w-3xl rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/[0.08] sm:p-7">
          <p className="font-display text-[11px] uppercase tracking-[0.2em] text-cerion-accent">In short</p>
          <ul className="mt-4 space-y-2.5">
            {summary.map((point, i) => (
              <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-white/75">
                <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-[1px] bg-cerion-accent" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-white/40">This summary is for convenience; the full text below is what applies.</p>
        </aside>
      )}

      <div className="mt-12 grid gap-10 lg:mt-16 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-16">
        <nav aria-label="On this page" className="lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto">
          <details className="group rounded-xl ring-1 ring-white/[0.08] lg:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium text-white/75 [&::-webkit-details-marker]:hidden">
              On this page
              <span aria-hidden className="text-white/40 transition-transform group-open:rotate-180">▾</span>
            </summary>
            <div className="border-t border-white/[0.06] px-3 py-2">
              <Toc sections={sections} />
            </div>
          </details>
          <div className="hidden lg:block">
            <p className="mb-3 font-display text-[11px] uppercase tracking-[0.2em] text-white/40">On this page</p>
            <Toc sections={sections} />
          </div>
        </nav>

        <div className="max-w-3xl">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-24 border-t border-white/[0.07] py-10 first:border-t-0 first:pt-0">
              <h2 id={`${s.id}-h`} className="flex items-baseline gap-3 text-xl font-semibold tracking-tight text-cerion-paper sm:text-2xl">
                <span className="font-display text-sm font-normal text-white/30">{String(i + 1).padStart(2, "0")}</span>
                <span>{s.title}</span>
              </h2>
              <div className="legal-prose mt-4">{s.body}</div>
            </section>
          ))}
        </div>
      </div>
    </article>
  );
}

/**
 * A table that stays readable on a phone: a normal table from `sm` up; below that each row
 * becomes a card with every cell labelled by its column (no sideways scrolling).
 */
export function DataTable({ columns, rows, caption }: { columns: string[]; rows: React.ReactNode[][]; caption?: string }) {
  return (
    <table className="data-table w-full border-collapse text-sm">
      {caption && <caption className="sr-only">{caption}</caption>}
      <thead className="hidden sm:table-header-group">
        <tr>
          {columns.map((c) => (
            <th key={c} scope="col" className="border-b border-white/10 py-2.5 pr-4 text-left align-bottom text-xs font-semibold uppercase tracking-wider text-white/45">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="mb-3 block rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/[0.06] sm:mb-0 sm:table-row sm:rounded-none sm:bg-transparent sm:p-0 sm:ring-0">
            {r.map((cell, j) => (
              <td
                key={j}
                data-label={columns[j]}
                className="block py-1 align-top text-white/70 before:mb-0.5 before:block before:text-[11px] before:font-semibold before:uppercase before:tracking-wider before:text-white/40 before:content-[attr(data-label)] first:font-medium first:text-cerion-paper sm:table-cell sm:border-b sm:border-white/[0.06] sm:py-3 sm:pr-4 sm:before:hidden"
              >
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
