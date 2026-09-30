import { CerionMark } from "@/components/brand/CerionMark";
import { StageTheme, STAGE_THEME_SCRIPT } from "@/components/brand/StageTheme";
import { SiteFooter } from "./SiteFooter";

/**
 * Chrome for the public pages that aren't the landing (contact, legal): the stage palette, a
 * server-rendered header and the footer. No client JS beyond StageTheme — the phone menu is a
 * native <details>, so it works before (and without) hydration.
 */
const NAV = [
  { href: "/?view=site#product", label: "Product" },
  { href: "/?view=site#features", label: "Features" },
  { href: "/?view=site#pricing", label: "Pricing" },
  { href: "/contact", label: "Contact" },
];

function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-cerion-stage/80 backdrop-blur-xl">
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-2 px-4 sm:px-8">
        {/* Plain anchors, as on the landing (components/landing/Sections.tsx): next/link from these
            server pages would pull the signed-in app's chunks into public pages. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/?view=site" className="flex shrink-0 items-center gap-2.5 text-cerion-paper" aria-label="Cerion — home">
          <CerionMark size={28} tone="dark" />
          <span className="hidden font-display text-lg leading-none mini:inline">Cerion</span>
        </a>
        <ul className="hidden items-center gap-8 text-sm text-white/60 md:flex">
          {NAV.map((l) => (
            <li key={l.href}>
              <a href={l.href} className="transition-colors hover:text-cerion-paper">
                {l.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-1 sm:gap-2">
          <details className="group relative md:hidden">
            <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-md text-white/75 hover:text-cerion-paper [&::-webkit-details-marker]:hidden">
              <span className="sr-only">Menu</span>
              <span aria-hidden className="flex w-4 flex-col gap-[3px]">
                <span className="h-[2px] rounded-full bg-current transition-transform group-open:translate-y-[5px] group-open:rotate-45" />
                <span className="h-[2px] rounded-full bg-current transition-opacity group-open:opacity-0" />
                <span className="h-[2px] rounded-full bg-current transition-transform group-open:-translate-y-[5px] group-open:-rotate-45" />
              </span>
            </summary>
            <ul className="fixed inset-x-3 top-[4.25rem] overflow-hidden rounded-xl bg-cerion-stage/95 p-2 ring-1 ring-white/10 backdrop-blur-xl">
              {NAV.map((l) => (
                <li key={l.href}>
                  <a href={l.href} className="block rounded-lg px-4 py-3 text-base text-white/80 hover:bg-white/[0.06] hover:text-cerion-paper">
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </details>
          <a href="/login" className="inline-flex h-10 items-center rounded-md px-2.5 text-sm font-medium text-white/75 transition-colors hover:text-cerion-paper sm:px-3">
            Log in
          </a>
          <a href="/signup" className="inline-flex h-10 items-center rounded-md bg-cerion-accent px-3 text-sm font-semibold text-white transition-colors hover:bg-cerion-accent-dark sm:px-4">
            Sign up
          </a>
        </div>
      </nav>
    </header>
  );
}

export function PublicPage({ children }: { children: React.ReactNode }) {
  return (
    <div className="stage-page stage-surface flex min-h-screen flex-col bg-cerion-stage text-cerion-paper">
      <script dangerouslySetInnerHTML={{ __html: STAGE_THEME_SCRIPT }} />
      <StageTheme />
      <a
        href="#main"
        className="sr-only z-[110] rounded-md bg-cerion-paper px-4 py-2 text-sm font-semibold text-cerion-stage focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
