import type { Metadata } from "next";
import { PublicPage } from "@/components/site/PublicPage";
import { LegalDoc, type LegalSection } from "@/components/site/LegalDoc";
import { Reach } from "@/components/site/legalBits";
import { SITE } from "@/lib/site/company";

export const metadata: Metadata = {
  title: "Security & Disclosure — Cerion",
  description: "How Cerion protects your work, and how to report a vulnerability.",
};

// Every statement here must stay true of the code: RLS isolation, hashed API tokens, server-only
// provider keys and the engine gateway, spend reservations, TOTP two-factor, HSTS/frame headers.
const sections: LegalSection[] = [
  {
    id: "overview",
    title: "How we protect your work",
    body: (
      <>
        <h3>Data</h3>
        <ul>
          <li>Encrypted in transit (TLS, with HTTP Strict Transport Security) and at rest.</li>
          <li>Each account&apos;s projects are isolated by row-level security in the database, so one customer&apos;s query can&apos;t read another&apos;s data — enforced by the database itself, not only by the app.</li>
          <li>Stored images live at long, unguessable addresses; share links can be revoked at any time.</li>
        </ul>
        <h3>Accounts</h3>
        <ul>
          <li>Two-factor authentication (authenticator app) available on every account.</li>
          <li>API tokens for the CAD plugins are stored only as hashes, scoped to your account, and revocable.</li>
          <li>Access is invitation-based while we grow, and email addresses are verified before anything can be spent.</li>
        </ul>
        <h3>The render engine</h3>
        <ul>
          <li>Credentials for the services that run our models never leave our servers; browsers talk only to Cerion.</li>
          <li>Every render is authenticated, rate-limited and priced server-side, and reserved against your plan&apos;s credits before it starts.</li>
          <li>Jobs in flight are identified by encrypted, tamper-proof tokens bound to your account.</li>
          <li>We only fetch images from our own storage, never from arbitrary addresses.</li>
        </ul>
        <h3>Operations</h3>
        <ul>
          <li>Least-privilege access to production systems, secrets kept out of source code, and automated tests for our security boundaries on every change.</li>
          <li>Regular encrypted backups.</li>
          <li>Suppliers are chosen for their security practices and bound by data-processing and confidentiality terms.</li>
        </ul>
      </>
    ),
  },
  {
    id: "incidents",
    title: "If something goes wrong",
    body: (
      <p>
        We investigate security events promptly. If a breach affects your personal data we&apos;ll notify you without undue delay, and the relevant
        regulator within 72 hours where the law requires, with what happened, what it means for you, and what we&apos;re doing about it.
      </p>
    ),
  },
  {
    id: "disclosure",
    title: "Reporting a vulnerability",
    body: (
      <>
        <p>
          If you believe you&apos;ve found a security issue in Cerion, please tell us through <Reach kind="security" />. Include what you found, where,
          steps to reproduce, and its potential impact. We acknowledge reports within three working days and keep you updated until it&apos;s fixed.
        </p>
        <h3>Please</h3>
        <ul>
          <li>Only test against your own account and data; stop and tell us as soon as you reach anyone else&apos;s.</li>
          <li>Don&apos;t degrade the service (no denial-of-service, spam or load testing), and don&apos;t use social engineering or physical attacks.</li>
          <li>Don&apos;t run up usage beyond your own account&apos;s credits, or try to reach the systems and providers behind Cerion.</li>
          <li>Give us reasonable time to fix the issue before sharing it publicly.</li>
        </ul>
        <h3>Our promise</h3>
        <p>
          If you act in good faith and within these rules, we won&apos;t pursue legal action against you for your research, we&apos;ll work with you to
          understand and fix the issue, and we&apos;ll credit you if you wish. We don&apos;t run a paid bug bounty at the moment.
        </p>
      </>
    ),
  },
  {
    id: "questions",
    title: "Security questionnaires",
    body: (
      <p>
        Evaluating Cerion for your studio? Ask through <Reach kind="general" /> — we&apos;re happy to answer security questionnaires and to put a
        Data Processing Addendum in place.
      </p>
    ),
  },
];

export default function SecurityPage() {
  return (
    <PublicPage>
      <LegalDoc
        title="Security & Disclosure"
        updated={SITE.legalUpdated}
        summary={[
          "Encrypted in transit and at rest; accounts isolated by the database itself.",
          "Two-factor sign-in, hashed API tokens, and model credentials that never reach a browser.",
          "Found a vulnerability? Report it — we won't pursue good-faith research.",
        ]}
        sections={sections}
      />
    </PublicPage>
  );
}
