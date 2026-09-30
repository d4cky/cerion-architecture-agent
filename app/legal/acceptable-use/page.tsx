import type { Metadata } from "next";
import { PublicPage } from "@/components/site/PublicPage";
import { LegalDoc, type LegalSection } from "@/components/site/LegalDoc";
import { Reach } from "@/components/site/legalBits";
import { SITE } from "@/lib/site/company";

export const metadata: Metadata = {
  title: "Acceptable Use Policy — Cerion",
  description: "What you can't do with Cerion, and how we enforce it.",
};

const sections: LegalSection[] = [
  {
    id: "purpose",
    title: "Why this policy exists",
    body: (
      <p>
        Cerion is built for architects, designers and the people they work with. This policy keeps it safe, lawful and fair to share. It is part of our{" "}
        <a href="/terms">Terms of Service</a> and applies to everything you upload, write, generate or share, and to how you use the studio, plugins and
        API.
      </p>
    ),
  },
  {
    id: "content",
    title: "Content you may not upload, request or share",
    body: (
      <ul>
        <li>Anything illegal where you or we operate, or that promotes illegal activity.</li>
        <li>Sexual content involving minors, in any form — we report it to the authorities.</li>
        <li>Sexual or intimate imagery of real people, or any non-consensual intimate imagery.</li>
        <li>Content that harasses, threatens, demeans or incites hatred or violence against people or groups.</li>
        <li>Violent extremist or terrorist content, or content that glorifies serious harm.</li>
        <li>Material that infringes someone else&apos;s copyright, trade marks, design rights, privacy or publicity rights — including drawings or photographs you don&apos;t have permission to use.</li>
        <li>Personal data about others that you have no right to process, or special-category data you don&apos;t need.</li>
      </ul>
    ),
  },
  {
    id: "deception",
    title: "Misleading use of renders",
    body: (
      <>
        <p>Architectural imagery shapes decisions people make about money and places. So don&apos;t use Cerion to:</p>
        <ul>
          <li>present an AI render as a photograph of an existing or completed building where that could mislead buyers, tenants, investors, clients or authorities;</li>
          <li>misrepresent a scheme in a planning, permitting, funding or sales context — for example by showing views, materials, massing or surroundings that aren&apos;t proposed;</li>
          <li>impersonate a real architect, practice or brand, or pass off another designer&apos;s identifiable work as yours;</li>
          <li>create deceptive images of real, identifiable people.</li>
          <li>remove or tamper with the marks that identify a render as AI-generated, such as invisible watermarks or content-credential metadata.</li>
        </ul>
        <p>
          We encourage you to label AI visualisations as such wherever the context isn&apos;t obvious.
        </p>
      </>
    ),
  },
  {
    id: "platform",
    title: "Protecting the platform",
    body: (
      <ul>
        <li>Don&apos;t get around daily budgets, included allowances, rate limits, access controls or suspensions — including with multiple accounts or shared tokens.</li>
        <li>Don&apos;t probe, scan or test our systems for vulnerabilities, except under our <a href="/legal/security#disclosure">disclosure policy</a>.</li>
        <li>Don&apos;t attempt to identify, reach or call the systems and providers behind Cerion through or around the Service, or to extract our prompts, models, weights or configuration.</li>
        <li>Don&apos;t reverse engineer or decompile the Service, except where the law expressly allows it.</li>
        <li>Don&apos;t scrape, crawl or bulk-download the Service, or overload it (including denial-of-service).</li>
        <li>Don&apos;t upload malware, or use Cerion to send spam or phishing.</li>
        <li>Don&apos;t resell, sublicense or offer access to the Service to third parties without a written agreement with us.</li>
        <li>Don&apos;t use Cerion or its outputs to build or train a competing image-generation service.</li>
      </ul>
    ),
  },
  {
    id: "enforcement",
    title: "Enforcement",
    body: (
      <>
        <p>
          We use automated checks — models&apos; own safety filters, rate limits and spend controls — and we review reports. Depending on how serious it
          is, we may block a request, remove content, disable a share link, restrict features, or suspend or close an account. Where we can, we&apos;ll
          tell you why and give you a chance to respond.
        </p>
        <p>We report content to law enforcement where the law requires it or where someone is in danger.</p>
      </>
    ),
  },
  {
    id: "report",
    title: "Reporting misuse",
    body: (
      <p>
        If you see something on Cerion — for example through a share link — that breaks this policy, tell us through <Reach kind="security" />.
        Include the link and what&apos;s wrong. If you believe your work was used without permission, include enough detail for us to identify it and
        your rights in it.
      </p>
    ),
  },
];

export default function AcceptableUsePage() {
  return (
    <PublicPage>
      <LegalDoc
        title="Acceptable Use Policy"
        updated={SITE.legalUpdated}
        summary={[
          "Only upload what you have the rights to.",
          "No illegal, sexual-exploitation, hateful or violent content — ever.",
          "Don't pass AI renders off as photos of real, built buildings where that could mislead.",
          "Don't try to get around limits, or to reach the systems behind Cerion.",
        ]}
        sections={sections}
      />
    </PublicPage>
  );
}
