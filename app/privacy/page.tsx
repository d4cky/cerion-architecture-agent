// DRAFT privacy policy scaffold — pre-filled with the real data flows + sub-processors so a
// lawyer can finalise it. NOT legal advice. Replace [bracketed] items and get it reviewed.
export const metadata = { title: "Privacy Policy — Cerion" };

const UPDATED = "2026-06-25";

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-12 text-neutral-800 dark:text-neutral-200">
      <h1 className="text-2xl font-semibold">Privacy Policy</h1>
      <p className="mt-1 text-sm text-neutral-500">Last updated {UPDATED} · Draft for review</p>

      <Section title="Who we are">
        Cerion (&ldquo;we&rdquo;) provides AI-assisted architectural visualization. Contact: [your contact email].
        Data controller: [your legal entity / name and address].
      </Section>

      <Section title="What we collect">
        <ul className="list-disc space-y-1 pl-5">
          <li><b>Account:</b> your email address (for sign-in via magic link).</li>
          <li><b>Content you create:</b> images you upload, render instructions/prompts, and the renders we generate.</li>
          <li><b>Usage:</b> render history, costs, and security events (rate-limit/spend records) tied to your account.</li>
        </ul>
        We do not use tracking/advertising cookies. Authentication uses an essential session cookie only.
      </Section>

      <Section title="How we use it">
        To provide the service (generate and store your renders), enforce fair-use and spend limits, secure the
        platform, and communicate with you about your account. Legal bases (GDPR): performance of contract and our
        legitimate interest in operating a secure service.
      </Section>

      <Section title="Sub-processors">
        We share data only with the providers needed to run the product:
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li><b>Supabase</b> — authentication &amp; database (account, projects, render history). Hosted in Singapore (AWS ap-southeast-1).</li>
          <li><b>Cloudflare R2</b> — image storage (uploads, renders, thumbnails), served via CDN.</li>
          <li><b>fal.ai</b> — runs the image-generation models on your prompts/images.</li>
          <li><b>Google (Gemini)</b> — prompt enhancement and quality scoring of renders.</li>
          <li><b>Vercel</b> — application hosting.</li>
        </ul>
        Your prompts and images are sent to fal.ai and Google to generate and score renders. We do not sell your data.
        Confirm each provider&apos;s data-processing terms and that they do not train models on your content. [Verify &amp; sign DPAs.]
      </Section>

      <Section title="International transfers">
        Some providers process data outside your country (e.g. the US). Where required, transfers rely on appropriate
        safeguards such as Standard Contractual Clauses. [Confirm with counsel.]
      </Section>

      <Section title="Retention">
        We keep your content while your account is active. Deleting your account permanently removes your profile,
        projects, renders, and stored images. Some security logs may be retained briefly in anonymized form.
      </Section>

      <Section title="Your rights">
        You can access, export, and delete your data at any time from <b>Account → Your data</b> (export as JSON, or
        permanently delete your account). EU/UK users also have rights to rectification, restriction, and to lodge a
        complaint with a supervisory authority. Email [your contact email] for any request.
      </Section>

      <Section title="Security">
        Data is encrypted in transit (HTTPS) and at rest. Access between users is isolated at the database level.
        If a breach affecting your data occurs, we will notify affected users and regulators as required by law.
      </Section>

      <p className="mt-8 text-xs text-neutral-400">
        This is a draft scaffold, not final legal text. Have it reviewed by qualified counsel before launch.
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
