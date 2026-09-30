/**
 * Public company details for the footer, legal pages, contact page and security.txt. Everything
 * that identifies the operating entity comes from the deployment's environment, so nothing
 * personal is hard-coded and the pages read correctly before the details are filled in.
 *
 * Emails here are PUBLISHED. Only ever set role addresses (hello@, privacy@, security@) — never a
 * personal inbox. When one isn't set, the pages route people to the contact form instead.
 *
 * Server-only by convention (read in server components and routes); nothing here is secret, but
 * the non-NEXT_PUBLIC variables only resolve on the server.
 */

const env = (name: string): string | null => process.env[name]?.trim() || null;

export const SITE = {
  brand: "Cerion",
  /** The line under the mark in the footer — the brand's quote. */
  quote: "Keep the building. Change the world around it.",
  instagram: "https://www.instagram.com/cerion.architectloop/",
  instagramHandle: "@cerion.architectloop",
  /** When the legal texts were last revised. */
  legalUpdated: "30 September 2026",
};

export function company() {
  return {
    entity: env("CERION_LEGAL_ENTITY") ?? SITE.brand,
    address: env("CERION_LEGAL_ADDRESS"),
    registration: env("CERION_COMPANY_NUMBER"),
    governingLaw: env("CERION_GOVERNING_LAW"),
    contactEmail: env("CERION_CONTACT_EMAIL"),
    privacyEmail: env("CERION_PRIVACY_EMAIL") ?? env("CERION_CONTACT_EMAIL"),
    securityEmail: env("CERION_SECURITY_EMAIL") ?? env("CERION_CONTACT_EMAIL"),
  };
}

/** The contact form, preset to a topic — the always-available channel for every request. */
export const contactHref = (topic?: string) => (topic ? `/contact?topic=${topic}` : "/contact");

/** Every legal document, in the order the hub and footer list them. */
export const LEGAL_DOCS = [
  { href: "/terms", title: "Terms of Service", blurb: "The agreement between you and Cerion: accounts, plans and credits, content, liability." },
  { href: "/privacy", title: "Privacy Policy", blurb: "What we collect, why, who processes it for us, and your rights." },
  { href: "/legal/acceptable-use", title: "AI Acceptable Use", blurb: "How everyone, our team included, may use Cerion's AI." },
  { href: "/legal/ai", title: "AI & Your Content", blurb: "How the models use your images and prompts, who owns the renders, and the limits of AI output." },
  { href: "/legal/cookies", title: "Cookies & Storage", blurb: "The few strictly necessary cookies we use — no tracking, no ads." },
  { href: "/legal/security", title: "Security & Disclosure", blurb: "How we protect your work, and how to report a vulnerability." },
] as const;
