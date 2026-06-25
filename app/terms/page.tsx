// DRAFT terms of service scaffold. NOT legal advice — replace [bracketed] items and get reviewed.
export const metadata = { title: "Terms of Service — Cerion" };

const UPDATED = "2026-06-25";

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-12 text-neutral-800 dark:text-neutral-200">
      <h1 className="text-2xl font-semibold">Terms of Service</h1>
      <p className="mt-1 text-sm text-neutral-500">Last updated {UPDATED} · Draft for review</p>

      <Section title="1. The service">
        Cerion provides AI-assisted architectural visualization. During our private beta, access is invite-only and
        features and limits may change. We may modify or discontinue the service at any time.
      </Section>

      <Section title="2. Your account">
        You must provide a valid email and keep your account secure. You&apos;re responsible for activity under your
        account. We may suspend accounts that abuse the service, exceed fair-use limits, or attempt to harm the platform.
      </Section>

      <Section title="3. Acceptable use">
        Don&apos;t upload content you don&apos;t have rights to, generate illegal or infringing material, attempt to
        bypass spend/rate limits, probe or attack the system, or use it to harass others. We apply per-user and global
        usage limits and may reject requests that hit them.
      </Section>

      <Section title="4. Your content">
        You retain ownership of images you upload and renders you create. You grant us the limited rights needed to
        store, process, and display them to provide the service (including sending them to our AI sub-processors to
        generate and score renders). See the <a className="text-cerion-accent underline" href="/privacy">Privacy Policy</a>.
      </Section>

      <Section title="5. AI output">
        AI-generated renders may contain inaccuracies or artifacts and are provided &ldquo;as is.&rdquo; They are
        visualization aids, not engineering or construction documents. Verify anything you rely on professionally.
      </Section>

      <Section title="6. Fees">
        Beta access may be free or subject to usage caps. Any paid plans, pricing, and billing terms will be presented
        before you incur charges. [Update when billing launches.]
      </Section>

      <Section title="7. Disclaimers &amp; liability">
        The service is provided &ldquo;as is&rdquo; without warranties. To the maximum extent permitted by law, our
        liability is limited [specify cap]. [Have counsel set warranty/liability/indemnity terms for your jurisdiction.]
      </Section>

      <Section title="8. Termination">
        You can delete your account anytime from Account → Your data. We may terminate access for breach of these terms.
      </Section>

      <Section title="9. Contact">
        Questions: [your contact email]. Governing law: [your jurisdiction].
      </Section>

      <p className="mt-8 text-xs text-neutral-400">
        Draft scaffold, not final legal text. Have it reviewed by qualified counsel before launch.
      </p>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">{title}</h2>
      <div className="mt-2 text-sm leading-relaxed">{children}</div>
    </section>
  );
}
