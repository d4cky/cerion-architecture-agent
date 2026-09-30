import { KNOWLEDGE_BASE } from "@/lib/prompt/knowledgeBase";
import { MIN_TRAINING_IMAGES } from "@/lib/flywheel/cohorts";
import { modelPrices } from "@/lib/landing/facts";
import type { PublicSiteData } from "@/lib/landing/publicData";
import type { VocabEntry } from "@/lib/landing/lab";
import { BriefCompiler } from "./lab/BriefCompiler";
import { MaskBrush } from "./lab/MaskBrush";
import { BlindCompare } from "./lab/BlindCompare";
import { BudgetPlanner } from "./lab/BudgetPlanner";
import { LiveReview } from "./lab/LiveReview";

/**
 * The studio, hands-on: five things Cerion does, running on the page — type a brief, paint a mask,
 * judge a compare run, plan a day's budget, sit in on a review. Nothing is sent anywhere. Server
 * component: it hands each demo only the data it needs (the vocabulary's terms and keywords, never
 * the phrasing the compiler adds; model display names and prices, never provider ids).
 */
function Card({ className = "", eyebrow, title, body, children }: { className?: string; eyebrow: string; title: string; body: string; children: React.ReactNode }) {
  return (
    <article className={`flex flex-col overflow-hidden rounded-2xl bg-white/[0.03] ring-1 ring-white/[0.07] ${className}`}>
      <header className="px-5 pt-5 sm:px-6 sm:pt-6">
        <p className="font-display text-[11px] uppercase tracking-[0.2em] text-cerion-accent">{eyebrow}</p>
        <h3 className="mt-2 text-lg font-semibold tracking-tight text-cerion-paper sm:text-xl">{title}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-white/55">{body}</p>
      </header>
      <div className="mt-4 flex flex-1 flex-col">{children}</div>
    </article>
  );
}

const ALSO = [
  { title: "Enhance to 4K", body: "Explore at draft resolution; take the keeper to 4K." },
  { title: "Your house style", body: `From ${MIN_TRAINING_IMAGES} renders you stand behind, a style model for your practice.` },
  { title: "Presentation boards", body: "Lay versions out on a titled board for the client meeting." },
  { title: "Batch runs", body: "Queue several instructions across a project in one go." },
  { title: "Render insights", body: "Quality, spend and model performance over time." },
  { title: "From your CAD", body: "Render straight from the viewport with a personal API token." },
];

export function Features({ data }: { data: PublicSiteData }) {
  const vocab: VocabEntry[] = KNOWLEDGE_BASE.map(({ term, keywords, category }) => ({ term, keywords, category }));
  const plans = data.plans.map((p) => ({ label: p.label, dailyCapUsd: p.dailyCapUsd }));
  return (
    <section id="features" className="cv-section scroll-mt-16 px-5 py-24 sm:px-8 sm:py-36">
      <div className="mx-auto max-w-[1200px]">
        <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">The studio, hands-on</p>
        <h2 className="mt-3 max-w-3xl text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-cerion-paper sm:text-6xl">
          Don&apos;t read about it. Try it.
        </h2>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/60 sm:text-lg">
          Five things Cerion does, running right here on the page. No account, and nothing you type leaves your browser.
        </p>

        <div className="mt-12 grid gap-4 lg:grid-cols-12">
          <Card
            className="lg:col-span-7"
            eyebrow="Brief compiler"
            title="Talk like a person. Get a structured brief."
            body="Cerion turns loose instructions into materials, light, weather, camera and mood — and keeps the building locked unless you say otherwise."
          >
            <BriefCompiler vocab={vocab} />
          </Card>
          <Card
            className="lg:col-span-5"
            eyebrow="Masked edits"
            title="Paint the part that should change."
            body="Brush over a region and only that region is regenerated. The rest of the render stays as it was."
          >
            <MaskBrush />
          </Card>
          <Card
            className="lg:col-span-4"
            eyebrow="Compare, blind"
            title="Which would you send?"
            body="A real compare run, unlabelled. Pick one, then see the models and the critic's ranking."
          >
            <BlindCompare />
          </Card>
          <Card
            className="lg:col-span-4"
            eyebrow="Budget planner"
            title="Know what a day buys."
            body="Every price is shown before you run it. Plan a day of revisions in seconds."
          >
            <BudgetPlanner plans={plans} models={modelPrices()} />
          </Card>
          <Card
            className="lg:col-span-4"
            eyebrow="Review together"
            title="The whole team, on the image."
            body="Live cursors and comments pinned where they matter. Tap the render to leave one."
          >
            <LiveReview />
          </Card>
        </div>

        <div className="mt-14">
          <p className="font-display text-xs uppercase tracking-[0.2em] text-white/45">Also in the studio</p>
          <ul className="mt-5 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {ALSO.map((a) => (
              <li key={a.title} className="flex gap-3">
                <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-[1px] bg-cerion-accent" />
                <p className="text-sm text-white/55">
                  <span className="font-medium text-cerion-paper">{a.title}.</span> {a.body}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
