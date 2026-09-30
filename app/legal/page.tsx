import type { Metadata } from "next";
import { PublicPage } from "@/components/site/PublicPage";
import { Reach } from "@/components/site/legalBits";
import { LEGAL_DOCS, SITE, company, contactHref } from "@/lib/site/company";

export const metadata: Metadata = {
  title: "Legal — Cerion",
  description: "Cerion's terms, privacy policy, acceptable use, AI, cookie and security policies, and company details.",
};

export default function LegalHubPage() {
  const c = company();
  return (
    <PublicPage>
      <div className="mx-auto max-w-[1200px] px-5 pb-24 pt-12 sm:px-8 sm:pt-20">
        <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">Legal</p>
        <h1 className="mt-3 max-w-3xl text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.02em] sm:text-5xl">
          The fine print, written to be read.
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/60 sm:text-lg">
          Every policy that applies to Cerion, each with a plain-language summary at the top. Last revised {SITE.legalUpdated}.
        </p>

        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {LEGAL_DOCS.map((d) => (
            <li key={d.href}>
              <a
                href={d.href}
                className="group flex h-full flex-col rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/[0.07] transition-colors hover:bg-white/[0.05] hover:ring-white/15"
              >
                <span className="text-lg font-semibold tracking-tight text-cerion-paper">{d.title}</span>
                <span className="mt-2 flex-1 text-sm leading-relaxed text-white/55">{d.blurb}</span>
                <span aria-hidden className="mt-5 text-sm font-medium text-cerion-accent transition-transform group-hover:translate-x-0.5">
                  Read →
                </span>
              </a>
            </li>
          ))}
        </ul>

        <div className="mt-16 grid gap-10 border-t border-white/[0.07] pt-12 md:grid-cols-3">
          <section>
            <h2 className="font-display text-[11px] uppercase tracking-[0.2em] text-white/40">Company</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="text-white/40">Operated by</dt>
                <dd className="text-cerion-paper">{c.entity}</dd>
              </div>
              {c.registration && (
                <div>
                  <dt className="text-white/40">Company number</dt>
                  <dd className="text-cerion-paper">{c.registration}</dd>
                </div>
              )}
              {c.address && (
                <div>
                  <dt className="text-white/40">Registered address</dt>
                  <dd className="text-cerion-paper">{c.address}</dd>
                </div>
              )}
            </dl>
          </section>
          <section>
            <h2 className="font-display text-[11px] uppercase tracking-[0.2em] text-white/40">For business customers</h2>
            <p className="mt-4 text-sm leading-relaxed text-white/60">
              We sign a Data Processing Addendum with studios that need one, and share our current sub-processor list, security answers and
              questionnaires under it.{" "}
              <a href={contactHref("sales")} className="text-cerion-accent underline underline-offset-4">
                Request the DPA
              </a>
              .
            </p>
          </section>
          <section className="legal-prose !text-sm">
            <h2 className="font-display text-[11px] uppercase tracking-[0.2em] text-white/40">Requests</h2>
            <p className="!mt-4">
              Privacy: <Reach kind="privacy" />.
            </p>
            <p>
              Security: <Reach kind="security" />.
            </p>
            <p>
              Everything else: <Reach kind="general" />.
            </p>
          </section>
        </div>
      </div>
    </PublicPage>
  );
}
