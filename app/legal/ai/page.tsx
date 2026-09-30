import type { Metadata } from "next";
import { PublicPage } from "@/components/site/PublicPage";
import { DataTable, LegalDoc, type LegalSection } from "@/components/site/LegalDoc";
import { Reach } from "@/components/site/legalBits";
import { SITE } from "@/lib/site/company";
import { MODEL_SPECS, ENHANCE_STEP } from "@/lib/engine/models/registry";

export const metadata: Metadata = {
  title: "AI & Your Content — Cerion",
  description: "How Cerion's AI models use your images and prompts, who owns the renders, and the limits of AI output.",
};

// Model display names come from the registry (neutral keys — nothing here names where a model runs).
const MODEL_ROLES: Record<string, string> = {
  "nano-banana-pro": "Edits and new images; the most detailed model, and the only one that renders at 4K.",
  "seedream-4.5": "Fast, economical edits once a source image exists.",
  "ideogram-v2": "First concepts from a written brief.",
  "structural-lines": "Renders from line drawings while keeping every line in place.",
  "structural-depth": "Renders from massing models while keeping volumes and camera.",
  "surgical-fill": "Changes only the area you paint; everything else stays pixel-identical.",
};

const creditsLine = (m: { credits: number; includedInPlan?: boolean }) =>
  m.includedInPlan ? `Included on Studio, otherwise ${m.credits}` : String(m.credits);

function sections(): LegalSection[] {
  const models = MODEL_SPECS.filter((m) => m.status !== "retired");
  return [
    {
      id: "what-ai-does",
      title: "What AI does in Cerion",
      body: (
        <>
          <p>Cerion uses several kinds of AI, each for one job:</p>
          <ul>
            <li>
              <strong>Image models</strong> generate and edit renders from your images and instructions.
            </li>
            <li>
              <strong>A brief compiler</strong> turns loose instructions into a structured brief (materials, light, weather, camera, mood).
            </li>
            <li>
              <strong>A quality critic</strong> scores each render on adherence, consistency, realism, artefacts and framing, so the strongest one shows first.
            </li>
            <li>
              <strong>House style</strong> (optional) — a small style model trained only on renders your studio endorsed.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "models",
      title: "The models",
      body: (
        <>
          <DataTable
            caption="Image models available in Cerion"
            columns={["Model", "What it's for", "Credits per run"]}
            rows={[
              ...models.map((m) => [m.label, MODEL_ROLES[m.id] ?? "—", creditsLine(m)]),
              [ENHANCE_STEP.label, "Upscales a render you already like to 4K, without regenerating it.", creditsLine(ENHANCE_STEP)],
            ]}
          />
          <p>
            <strong>Included</strong> tools run on a paid plan&apos;s daily allowance of included runs and take no credits until it&apos;s used; the credits
            shown apply after that, and on the free trial. Your plan&apos;s credits and allowance are on the pricing section of the home page and in the
            usage meter.
          </p>
          <p>
            Models are developed by their respective owners and run for us by specialised inference providers under contract. We choose, evaluate and
            change them to keep quality high and prices fair; the model that made each render is recorded in its history.
          </p>
        </>
      ),
    },
    {
      id: "your-data",
      title: "What happens to your images and prompts",
      body: (
        <ul>
          <li>They are sent to the model you chose only to produce the render you asked for, over encrypted connections.</li>
          <li>Each finished render is copied into Cerion&apos;s own storage straight away; the provider&apos;s temporary copy expires under its retention terms.</li>
          <li>We require the providers that process your content not to use it to train or improve their own models.</li>
          <li>Unless you switch it off, we use it to improve Cerion&apos;s own models (see below). We never sell it, publish it or show it to other customers.</li>
          <li>People at Cerion don&apos;t look at your projects, except to help when you ask, to investigate abuse or security issues, or where the law requires.</li>
          <li>Deleting a render, a project or your account deletes the stored images. Candidates you didn&apos;t keep are purged within 30 days.</li>
        </ul>
      ),
    },
    {
      id: "improving",
      title: "Improving Cerion",
      body: (
        <>
          <p>
            Cerion gets better by learning from real architectural work. Unless you switch it off, your prompts and the renders made for you are used
            to train and evaluate Cerion&apos;s own models: which instructions produce what, which renders people keep, where models go wrong.
          </p>
          <ul>
            <li>
              <strong>Your choice, any time.</strong> <em>Account → Improve Cerion</em>. Off means none of your work goes into any dataset or training
              run from that moment on.
            </li>
            <li>
              <strong>Kept apart from you.</strong> Training data carries no names or email addresses, and only a small, named group at Cerion can
              access it.
            </li>
            <li>
              <strong>Only your own, live work.</strong> Renders in the trash, from deleted accounts, or written by a collaborator who opted out are
              left out. Studios can have it off for every member under their agreement.
            </li>
            <li>
              <strong>Honest limits.</strong> A model that has already been trained can&apos;t unlearn what it saw. We rebuild training data from
              current consented work at least every 12 months.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "house-style",
      title: "House style",
      body: (
        <p>
          When your studio has endorsed enough renders — by approving them or taking them to 4K — Cerion can train a house-style model from them, so
          new drafts pick up your studio&apos;s look. It is trained only on your studio&apos;s endorsed renders, used only for your studio, and never
          shared. Ask through <Reach kind="privacy" /> and we&apos;ll delete it along with its training set.
        </p>
      ),
    },
    {
      id: "ownership",
      title: "Who owns the renders",
      body: (
        <>
          <p>
            You own what you upload. As between you and Cerion, and as far as the law allows, you also own the renders made for you — we claim no rights
            in them (see the <a href="/terms#your-content">Terms</a>).
          </p>
          <p>
            Copyright protection for AI-generated images varies by country and may depend on how much human creative input went into them. Similar
            prompts can produce similar images for different people, so renders may not be unique. If exclusivity matters, take legal advice.
          </p>
        </>
      ),
    },
    {
      id: "limits",
      title: "The limits of AI output",
      body: (
        <>
          <p className="callout">
            A render is a visualisation. It is not a design, engineering, planning or construction document and doesn&apos;t show code compliance,
            structural feasibility, true scale or how anything will look when built.
          </p>
          <ul>
            <li>Models can change geometry you didn&apos;t ask them to change, invent details, misread materials or produce artefacts. Geometry lock and the structural models reduce this; they don&apos;t eliminate it.</li>
            <li>Quality scores are an automated opinion that helps rank drafts — not a certification.</li>
            <li>Check every render before you use it professionally, and label AI visualisations where the context isn&apos;t obvious.</li>
          </ul>
        </>
      ),
    },
    {
      id: "safety",
      title: "Safety filters",
      body: (
        <p>
          Models apply their own safety filters. A request refused before it runs isn&apos;t charged; an output blocked after the model has run may
          be, because the work was done. We also enforce the{" "}
          <a href="/legal/acceptable-use">AI Acceptable Use Policy</a>. If you think a request was blocked by mistake, tell us through{" "}
          <Reach kind="general" />.
        </p>
      ),
    },
    {
      id: "decisions",
      title: "Automated decisions",
      body: (
        <p>
          Cerion doesn&apos;t make decisions about you that have legal or similarly significant effects. Automated checks limit spending and block abusive
          requests; if one affects your account and you disagree, a person will review it on request.
        </p>
      ),
    },
  ];
}

export default function AiPolicyPage() {
  return (
    <PublicPage>
      <LegalDoc
        title="AI & Your Content"
        updated={SITE.legalUpdated}
        intro={<p>What the models do with your work, what they never do with it, and what AI can and can&apos;t promise.</p>}
        summary={[
          "Your images and prompts are used only to make your renders.",
          "Providers may not train on them. We use them to improve Cerion's own models — unless you switch that off.",
          "You own your renders as far as the law allows.",
          "Renders are visualisations — always verify before relying on them.",
        ]}
        sections={sections()}
      />
    </PublicPage>
  );
}
