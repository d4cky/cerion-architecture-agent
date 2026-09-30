import type { Metadata } from "next";
import { PublicPage } from "@/components/site/PublicPage";
import { LegalDoc, type LegalSection } from "@/components/site/LegalDoc";
import { Operator, Reach } from "@/components/site/legalBits";
import { SITE, company } from "@/lib/site/company";

export const metadata: Metadata = {
  title: "Terms of Service — Cerion",
  description: "The agreement between you and Cerion: accounts, plans and credits, your content, AI output, liability.",
};

function sections(): LegalSection[] {
  const law = company().governingLaw;
  return [
    {
      id: "agreement",
      title: "The agreement",
      body: (
        <>
          <p>
            These Terms are an agreement between you and <Operator /> (&ldquo;Cerion&rdquo;, &ldquo;we&rdquo;) for the use of the Cerion website,
            studio, CAD plugins and API (the &ldquo;Service&rdquo;). By creating an account or using the Service you accept them, together with the{" "}
            <a href="/legal/acceptable-use">AI Acceptable Use Policy</a> and the <a href="/legal/ai">AI &amp; Your Content</a> terms, which form part of
            them. Our <a href="/privacy">Privacy Policy</a> explains how we handle personal data.
          </p>
          <p>
            If you use Cerion for a studio or company, you confirm you&apos;re authorised to accept these Terms for it, and &ldquo;you&rdquo; includes
            that organisation. A separately signed agreement with us takes precedence over these Terms where they conflict.
          </p>
          <p>You must be at least 18, or the age of majority where you live, and use Cerion for professional or personal creative work.</p>
        </>
      ),
    },
    {
      id: "service",
      title: "The Service",
      body: (
        <>
          <p>
            Cerion turns sketches, massing models, photographs and written briefs into architectural renders using AI image models, and lets you revise,
            compare, share and keep them. We choose, run and change the models and the infrastructure behind them to keep the Service good, fast and
            affordable; which models are offered may change over time.
          </p>
          <p>
            Access may be by invitation while we grow. Features marked as early or labs may change or be withdrawn. We may modify the Service, and will
            give reasonable notice before removing a feature you pay for.
          </p>
        </>
      ),
    },
    {
      id: "accounts",
      title: "Your account",
      body: (
        <ul>
          <li>Give accurate details and keep them current. One person per account; don&apos;t share sign-in details.</li>
          <li>Keep your credentials and API tokens secure; turn on two-factor authentication. You&apos;re responsible for activity under your account and tokens.</li>
          <li>
            Tell us promptly through <Reach kind="security" /> if you suspect unauthorised access.
          </li>
          <li>Don&apos;t create multiple accounts to get around credit allowances, limits or a suspension — including to claim more than one free trial.</li>
        </ul>
      ),
    },
    {
      id: "plans-and-credits",
      title: "Plans, credits and fees",
      body: (
        <>
          <p>
            Each plan comes with credits. The free trial is a one-off grant that doesn&apos;t expire; paid plans grant credits every month, refilled on
            the 1st (UTC), and unused monthly credits don&apos;t carry over. Every render shows the credits it takes before you run it; they are reserved
            when the render starts. If a model refuses a job before running it, the credits come back. Credits have no cash value and can&apos;t be
            sold, transferred or exchanged for money.
          </p>
          <p>
            Paid plans also include a daily allowance of included tool runs — the structural models, masked edits and 4K enhancement, as listed on the{" "}
            <a href="/legal/ai#models">AI page</a>. While the day&apos;s allowance lasts they take no credits; after that they take their usual credits.
            Allowances are for your own use in the studio (API renders always take credits), don&apos;t carry over, and are subject to the same fair-use and
            acceptable-use rules as everything else.
          </p>
          <p>
            Paid plans, prices and billing terms are shown before you incur any charge. Fees are exclusive of taxes unless stated. Credits already used
            are not refundable, except where the law requires or where the Service failed to deliver because of us. We may change prices or credit
            allowances for future periods with at least 30 days&apos; notice; you can cancel before the change takes effect. One free trial per person or
            studio.
          </p>
        </>
      ),
    },
    {
      id: "your-content",
      title: "Your content",
      body: (
        <>
          <p>
            <strong>You keep what&apos;s yours.</strong> You retain all rights in what you upload and write (&ldquo;Inputs&rdquo;). As between you and
            Cerion, and to the extent the law allows, you own the renders the Service generates for you (&ldquo;Outputs&rdquo;), and we assign to you any
            rights we may have in them.
          </p>
          <p>
            <strong>What you let us do.</strong> You grant us a worldwide, non-exclusive, royalty-free licence to host, copy, process, transmit and
            display your Inputs and Outputs as needed to provide, secure and support the Service for you — including sending them to the service
            providers that run the models for us, and training a house-style model used only for your studio. This licence ends when you delete the
            content or your account, apart from copies in backups that expire on their normal cycle.
          </p>
          <p id="improving">
            <strong>Improving Cerion.</strong> Unless you switch it off (<em>Account → Improve Cerion</em>), you also allow us to use your Inputs and
            Outputs, kept apart from your account details, to train, evaluate and improve Cerion&apos;s own models and features, and we may keep them
            in training datasets for that purpose. Switching it off applies from that moment: your content is left out of every dataset and training
            run after that, though a model already trained can&apos;t unlearn what it saw. Studios can have it switched off for all their members under
            their agreement with us.
          </p>
          <p>
            <strong>What we don&apos;t do.</strong> We don&apos;t sell your content, publish it, or show it to other customers, and we don&apos;t allow
            the providers that run models for us to train their own models on it. We don&apos;t look at your projects except to support you when you
            ask, to investigate abuse or security issues, to review training data under strict access controls, or where the law requires.
          </p>
          <p>
            <strong>Your responsibility.</strong> You confirm you have the rights and permissions needed for your Inputs — including drawings, photographs
            of existing buildings and any people or property in them — and that using them with the Service doesn&apos;t infringe anyone&apos;s rights.
          </p>
          <p>
            <strong>Feedback.</strong> If you send us suggestions, we may use them without obligation to you.
          </p>
        </>
      ),
    },
    {
      id: "ai-output",
      title: "AI output",
      body: (
        <>
          <p>
            AI output is generated by probability, not by an understanding of your project. Renders can contain errors — in geometry, scale, materials,
            lighting, text or context — and similar prompts can produce similar results for other users, so Outputs may not be unique.
          </p>
          <p className="callout">
            Renders are visualisations, not design, engineering, planning or construction documents. They don&apos;t show code compliance, structural
            feasibility or the appearance of anything as built. Check anything you rely on professionally, and don&apos;t present a render as a photograph
            of an existing or completed building where that could mislead.
          </p>
          <p>
            Quality scores and model comparisons are guidance to help you choose, not a guarantee. See <a href="/legal/ai">AI &amp; Your Content</a>.
          </p>
        </>
      ),
    },
    {
      id: "collaboration",
      title: "Collaboration and sharing",
      body: (
        <p>
          You control who sees your projects. People you invite get the role you give them, and anyone with a public share link can see what it shares
          until you revoke it. You&apos;re responsible for what you share and with whom, and for your collaborators&apos; use of your projects.
        </p>
      ),
    },
    {
      id: "plugins-and-api",
      title: "CAD plugins and API",
      body: (
        <p>
          API tokens are personal to your account and subject to the same credits and limits as the studio. Don&apos;t exceed documented rate limits, share
          tokens, or use the API to build a competing service, to benchmark the Service for publication without our written consent, or to extract the
          models, prompts or infrastructure behind it.
        </p>
      ),
    },
    {
      id: "acceptable-use",
      title: "Acceptable use",
      body: (
        <p>
          You must follow the <a href="/legal/acceptable-use">AI Acceptable Use Policy</a>. We may remove content or restrict use that breaks it.
        </p>
      ),
    },
    {
      id: "confidentiality",
      title: "Confidentiality",
      body: (
        <p>
          We treat your non-public projects as confidential and protect them with at least reasonable care. If you receive non-public information about
          Cerion (for example, in a pilot or under a partnership), keep it confidential and use it only for that purpose.
        </p>
      ),
    },
    {
      id: "suspension",
      title: "Suspension and termination",
      body: (
        <>
          <p>
            You can stop using Cerion and delete your account at any time from <em>Account → Your data</em>. We may suspend or end your access if you
            materially breach these Terms, create a security or legal risk, or don&apos;t pay fees due. Where reasonable we&apos;ll warn you first and
            give you the chance to fix the problem and to export your content.
          </p>
          <p>
            If we discontinue the Service, we&apos;ll give at least 30 days&apos; notice so you can export your work. Sections that by their nature should
            survive — ownership, disclaimers, liability, disputes — survive termination.
          </p>
        </>
      ),
    },
    {
      id: "disclaimers",
      title: "Disclaimers",
      body: (
        <p>
          Apart from the commitments in these Terms, the Service is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;. To the extent the law
          allows, we disclaim implied warranties such as merchantability, fitness for a particular purpose and non-infringement, and we don&apos;t
          promise the Service will be uninterrupted or error-free. Nothing in these Terms limits rights you have as a consumer that can&apos;t be limited
          by contract.
        </p>
      ),
    },
    {
      id: "liability",
      title: "Limitation of liability",
      body: (
        <>
          <p>
            To the extent the law allows, neither party is liable for indirect or consequential loss, or for loss of profits, revenue, business or data
            (other than our obligations to protect your data), arising from the Service. Each party&apos;s total liability arising from these Terms in any
            12-month period is limited to the greater of the fees you paid us in that period and USD 100.
          </p>
          <p>
            These limits don&apos;t apply to liability that can&apos;t be limited by law, such as for death or personal injury caused by negligence, or
            for fraud.
          </p>
        </>
      ),
    },
    {
      id: "indemnity",
      title: "Indemnity",
      body: (
        <p>
          If you use Cerion for a business, you&apos;ll defend and indemnify us against third-party claims arising from your Inputs, or from your use of
          the Service in breach of these Terms or the law, and we&apos;ll give you prompt notice and reasonable help with any such claim.
        </p>
      ),
    },
    {
      id: "changes",
      title: "Changes to these Terms",
      body: (
        <p>
          We may update these Terms. We&apos;ll give at least 30 days&apos; notice of material changes by email or in the studio; changes needed for
          legal or security reasons can take effect sooner. If you don&apos;t agree, you can stop using Cerion before the change applies.
        </p>
      ),
    },
    {
      id: "law",
      title: "Governing law and disputes",
      body: (
        <>
          <p>
            {law ? (
              <>
                These Terms are governed by the laws of <strong>{law}</strong>, and its courts have exclusive jurisdiction,
              </>
            ) : (
              <>These Terms are governed by the laws of the country where Cerion&apos;s operating entity is established, and its courts have jurisdiction,</>
            )}{" "}
            except that if you are a consumer you also keep the protection of the mandatory laws, and the right to go to the courts, of the country where
            you live.
          </p>
          <p>
            Before starting proceedings, please contact us — most issues can be resolved quickly and informally, and we&apos;ll respond within 30 days.
          </p>
        </>
      ),
    },
    {
      id: "general",
      title: "General",
      body: (
        <p>
          These Terms and the documents they refer to are the entire agreement about the Service. If a provision is unenforceable, the rest remains in
          effect. Failing to enforce a provision isn&apos;t a waiver. You may not assign these Terms without our consent; we may assign them to an
          affiliate or successor. Neither party is liable for delays caused by events beyond its reasonable control.
        </p>
      ),
    },
    {
      id: "contact",
      title: "Contact",
      body: (
        <p>
          Questions about these Terms: <Reach kind="general" />.
        </p>
      ),
    },
  ];
}

export default function TermsPage() {
  return (
    <PublicPage>
      <LegalDoc
        title="Terms of Service"
        updated={SITE.legalUpdated}
        intro={<p>The rules for using Cerion, written to be read. Where something matters, it&apos;s spelled out.</p>}
        summary={[
          "You own your uploads and, as far as the law allows, the renders made for you.",
          "We use your content to run Cerion for you and, unless you switch it off, to improve Cerion's own models — never sold, never shown to others.",
          "Prices are shown before a render runs; failed-before-running renders cost nothing.",
          "Renders are visualisations, not construction or planning documents — verify before you rely on them.",
        ]}
        sections={sections()}
      />
    </PublicPage>
  );
}
