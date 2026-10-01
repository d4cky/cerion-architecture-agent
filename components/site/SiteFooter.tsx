import { CerionMark } from "@/components/brand/CerionMark";
import { SITE, company, contactHref } from "@/lib/site/company";

/**
 * The site footer: the mark with the brand's quote, four link columns and the company line.
 * Server-rendered, no client JS, plain anchors (see components/landing/Sections.tsx for why the
 * public pages avoid next/link). `base` prefixes the landing's section anchors: "" on the landing
 * itself, "/?view=site" everywhere else.
 */
export function InstagramGlyph({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth={1.8}>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.4" cy="6.6" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function SiteFooter({ base = "/?view=site", phone = false }: { base?: string; /** The phone landing: its own sections, no sign-in. */ phone?: boolean }) {
  const c = company();
  const productLinks = phone
    ? [
        { href: "#workflows", label: "Workflows" },
        { href: "#pricing", label: "Pricing" },
      ]
    : [
        { href: `${base}#features`, label: "Features" },
        { href: `${base}#tech`, label: "How it works" },
        { href: `${base}#try`, label: "Try it" },
        { href: `${base}#pricing`, label: "Pricing" },
        { href: "/login", label: "Log in" },
        { href: "/signup", label: "Sign up" },
      ];
  const columns: { title: string; links: { href: string; label: string; external?: boolean }[] }[] = [
    {
      title: "Product",
      links: productLinks,
    },
    {
      title: "Company",
      links: [
        { href: "/contact", label: "Contact us" },
        { href: contactHref("sales"), label: "Book a demo" },
        { href: contactHref("partnership"), label: "Partnerships" },
        { href: contactHref("press"), label: "Press" },
        { href: SITE.instagram, label: "Instagram", external: true },
      ],
    },
    {
      title: "Legal",
      links: [
        { href: "/terms", label: "Terms of Service" },
        { href: "/privacy", label: "Privacy Policy" },
        { href: "/legal/acceptable-use", label: "AI Acceptable Use" },
        { href: "/legal/ai", label: "AI & Your Content" },
        { href: "/legal/cookies", label: "Cookies" },
      ],
    },
    {
      title: "Trust",
      links: [
        { href: "/legal/security", label: "Security" },
        { href: contactHref("security"), label: "Report a vulnerability" },
        { href: contactHref("privacy"), label: "Privacy request" },
        { href: "/legal", label: "All legal documents" },
      ],
    },
  ];

  return (
    <footer className="relative border-t border-white/[0.06] bg-cerion-stage px-5 pb-10 pt-16 sm:px-8 sm:pt-20">
      <div className="mx-auto max-w-[1200px]">
        <div className="grid gap-14 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-5">
            <a href={base || "/?view=site"} className="inline-flex items-center gap-3 text-cerion-paper" aria-label="Cerion — home">
              <CerionMark size={40} tone="dark" />
              <span className="font-display text-2xl leading-none">Cerion</span>
            </a>
            <blockquote className="mt-7 max-w-md text-balance text-2xl font-semibold leading-[1.2] tracking-[-0.015em] text-cerion-paper sm:text-[1.7rem]">
              <span aria-hidden className="mr-0.5 text-cerion-accent">&ldquo;</span>
              {SITE.quote}
              <span aria-hidden className="ml-0.5 text-cerion-accent">&rdquo;</span>
            </blockquote>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/50">
              Architectural visualisation for studios: sketch, massing or brief in — finished render out, revised in plain words.
            </p>
            <a
              href={SITE.instagram}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-7 inline-flex h-11 items-center gap-2.5 rounded-full border border-white/15 px-4 text-sm font-medium text-white/80 transition-colors hover:border-white/25 hover:text-cerion-paper"
            >
              <InstagramGlyph />
              <span>{SITE.instagramHandle}</span>
              <span className="sr-only">(opens Instagram in a new tab)</span>
            </a>
          </div>

          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-4 lg:col-span-7">
            {columns.map((col) => (
              <div key={col.title}>
                <p className="font-display text-[11px] uppercase tracking-[0.2em] text-white/40">{col.title}</p>
                <ul className="mt-4 space-y-1">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      <a
                        href={l.href}
                        {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                        className="inline-flex min-h-[36px] items-center text-sm text-white/60 transition-colors hover:text-cerion-paper"
                      >
                        {l.label}
                        {l.external && <span className="sr-only"> (opens in a new tab)</span>}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="mt-16 flex flex-col gap-4 border-t border-white/[0.06] pt-8 text-xs leading-relaxed text-white/40 sm:flex-row sm:items-end sm:justify-between">
          <p>
            © {new Date().getFullYear()} {c.entity}
            {c.registration && <> · Company no. {c.registration}</>}
            {c.address && (
              <>
                <br className="sm:hidden" />
                <span className="hidden sm:inline"> · </span>
                {c.address}
              </>
            )}
          </p>
          <p className="flex items-center gap-4">
            <span>Made for architects.</span>
            <a href={SITE.instagram} target="_blank" rel="noopener noreferrer" aria-label="Cerion on Instagram" className="text-white/55 hover:text-cerion-paper">
              <InstagramGlyph className="h-5 w-5" />
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
