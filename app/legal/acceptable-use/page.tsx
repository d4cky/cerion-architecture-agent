import type { Metadata } from "next";
import { PublicPage } from "@/components/site/PublicPage";
import { LegalDoc, type LegalSection } from "@/components/site/LegalDoc";
import { Reach } from "@/components/site/legalBits";
import { SITE } from "@/lib/site/company";

export const metadata: Metadata = {
  title: "AI Acceptable Use Policy — Cerion",
  description: "How everyone who uses Cerion, our own team included, may use its AI, and how we enforce it.",
};

const sections: LegalSection[] = [
  {
    id: "scope",
    title: "Who this applies to",
    body: (
      <>
        <p>
          Cerion is an AI tool for architects, designers and the people they work with. This policy sets out how everyone may use it:
        </p>
        <ul>
          <li>everyone with a Cerion account;</li>
          <li>everyone who opens, edits or comments on a shared project;</li>
          <li>anyone using the plugins or the API, and the people and tools acting for them;</li>
          <li>Cerion&apos;s own team (see <a href="#cerion">How Cerion uses AI</a>).</li>
        </ul>
        <p>
          It is part of our <a href="/terms">Terms of Service</a>. It applies to everything you upload, write, generate or share. Practices are welcome to
          adopt it as their own policy for AI rendering work.
        </p>
      </>
    ),
  },
  {
    id: "principles",
    title: "Five principles",
    body: (
      <ol>
        <li>
          <strong>A person is responsible.</strong> The AI drafts; you decide what to use and you answer for it.
        </li>
        <li>
          <strong>Only what you have the right to use.</strong> Your own work, or work you have permission to process with AI.
        </li>
        <li>
          <strong>Keep sensitive things out.</strong> Secrets, sensitive personal data and anything you don&apos;t need don&apos;t belong in a prompt
          or an upload.
        </li>
        <li>
          <strong>Be honest about AI.</strong> Don&apos;t pass a render off as a photograph or as someone else&apos;s work.
        </li>
        <li>
          <strong>Work with the safeguards, not around them.</strong> Credit allowances, rate limits and safety filters protect everyone.
        </li>
      </ol>
    ),
  },
  {
    id: "inputs",
    title: "What to put into Cerion",
    body: (
      <ul>
        <li>
          <strong>Drawings and photos you have the rights to.</strong> Check that your client agreement lets you process their drawings with cloud AI
          services. If it keeps the work out of AI training, switch off <a href="/legal/ai#improving">Improving Cerion</a> in your account, or ask us to
          switch it off for your whole practice.
        </li>
        <li>
          <strong>No secrets.</strong> Never put passwords, access keys, API tokens or payment details in a prompt, an image or a project name.
        </li>
        <li>
          <strong>Minimal personal data.</strong> Leave out identity documents, health data and other sensitive personal data. Crop or blur people,
          faces, house numbers and number plates you don&apos;t need. A prompt is content too: don&apos;t name clients or neighbours unless the work
          needs it.
        </li>
        <li>
          <strong>Uploaded something by mistake?</strong> Delete it from the project and tell us through <Reach kind="privacy" />. We&apos;ll help make
          sure it&apos;s gone.
        </li>
      </ul>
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
          Label AI visualisations wherever the context doesn&apos;t already make it obvious.
        </p>
      </>
    ),
  },
  {
    id: "review",
    title: "Check before you rely on it",
    body: (
      <>
        <p>
          A render is a visualisation, not a design, engineering, planning or construction document (see{" "}
          <a href="/legal/ai#limits">the limits of AI output</a>). So:
        </p>
        <ul>
          <li>Have a person check every render before it is used in a planning, sales, funding or client context.</li>
          <li>
            Don&apos;t rely on a render or a quality score alone for decisions with legal, financial or safety consequences, such as valuations,
            lending, sales or construction.
          </li>
          <li>Don&apos;t use Cerion to make automated decisions about people.</li>
        </ul>
      </>
    ),
  },
  {
    id: "model-rules",
    title: "Rules that come with the models",
    body: (
      <>
        <p>
          Some models in Cerion are made by other companies (see <a href="/legal/ai#models">the models</a>). Their usage policies apply to the requests
          they run, and this policy includes their restrictions. In particular:
        </p>
        <ul>
          <li>
            Don&apos;t try to get around a model&apos;s safety filters, for example by rewording or splitting a refused request, or hiding it in an image.
            If you think a refusal was a mistake, tell us through <Reach kind="general" />.
          </li>
          <li>Don&apos;t use a model&apos;s outputs to build a model that competes with it.</li>
          <li>Keep the marks that identify a render as AI-generated (see <a href="#deception">Misleading use of renders</a>).</li>
        </ul>
      </>
    ),
  },
  {
    id: "platform",
    title: "Protecting the platform",
    body: (
      <ul>
        <li>Don&apos;t get around credit allowances, included runs, rate limits, access controls or suspensions — including with multiple accounts, repeated free trials or shared tokens.</li>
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
    id: "teams",
    title: "Practices and shared projects",
    body: (
      <ul>
        <li>Everyone you invite to a project must follow this policy. Owners decide who can view or edit, and can remove access at any time.</li>
        <li>If you use Cerion for a practice, tell the people who use it about this policy. Check that client agreements allow the work to be processed with AI.</li>
        <li>
          If your practice&apos;s agreements keep work out of AI training, ask us to switch <a href="/legal/ai#improving">Improving Cerion</a> off for
          every member.
        </li>
      </ul>
    ),
  },
  {
    id: "cerion",
    title: "How Cerion uses AI",
    body: (
      <>
        <p>This policy binds our team too. We use AI tools, including coding assistants, to build and run Cerion, under these rules:</p>
        <ul>
          <li>
            Your uploads, prompts and renders are processed only by the systems that run the Service. Our team doesn&apos;t paste them into other AI
            tools, not even to fix a problem.
          </li>
          <li>Secrets such as access keys never go into an AI tool.</li>
          <li>A person approves every change to Cerion before it ships, and every change to these policies before we publish it.</li>
          <li>Only a small, named group can access training data, and every export of it is logged.</li>
          <li>
            Before a new model or supplier handles your content, we check its security, its data terms and its own usage rules. We update{" "}
            <a href="/legal/ai">AI &amp; Your Content</a> if what we tell you changes.
          </li>
          <li>
            Everyone on the team learns how the models work and where they fail, and how to report a problem. We keep a record of that training.
          </li>
        </ul>
      </>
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
    title: "Reporting misuse and mistakes",
    body: (
      <>
        <p>
          If you see something on Cerion that breaks this policy, for example through a share link, tell us through <Reach kind="security" />.
          Include the link and what&apos;s wrong. If you believe your work was used without permission, include enough detail for us to identify it
          and your rights in it.
        </p>
        <p>
          Report AI problems the same way: an output that is harmful or infringing, content that reached the wrong people, or an AI feature doing
          something it shouldn&apos;t. We investigate each report. If personal data is affected, we notify people as our{" "}
          <a href="/legal/security#incidents">security page</a> describes.
        </p>
      </>
    ),
  },
  {
    id: "standards",
    title: "Standards and reviews",
    body: (
      <>
        <p>
          This policy follows the structure of ISO/IEC 42001 (AI management systems) and the NIST AI Risk Management Framework. It also reflects the
          EU AI Act&apos;s rules on AI literacy and on transparency about AI-generated images.
        </p>
        <p>
          We review it at least every 12 months, and whenever we add a model, a supplier changes its rules or the law changes. We give notice of
          material changes as the <a href="/terms#changes">Terms</a> describe.
        </p>
      </>
    ),
  },
];

export default function AcceptableUsePage() {
  return (
    <PublicPage>
      <LegalDoc
        title="AI Acceptable Use Policy"
        updated={SITE.legalUpdated}
        intro={<p>One policy for everyone who uses Cerion, our own team included.</p>}
        summary={[
          "A person is responsible for every render that gets used. Check it before you rely on it.",
          "Only upload what you have the rights to, and keep secrets and sensitive personal data out.",
          "No illegal, sexual-exploitation, hateful or violent content, ever.",
          "Be honest about AI: label renders, keep their AI marks, and don't pass them off as photos.",
          "Don't get around credits, safety filters or the systems behind Cerion.",
        ]}
        sections={sections}
      />
    </PublicPage>
  );
}
