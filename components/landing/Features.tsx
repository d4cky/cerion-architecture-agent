import { modelPrices } from "@/lib/landing/facts";
import type { PublicSiteData } from "@/lib/landing/publicData";
import { VersionTree } from "./lab/VersionTree";
import { MaskBrush } from "./lab/MaskBrush";
import { GeometryCheck } from "./lab/GeometryCheck";
import { BudgetPlanner } from "./lab/BudgetPlanner";
import { LiveReview } from "./lab/LiveReview";

/**
 * The studio, hands-on: five things Cerion does that most AI renderers don't — branch any version,
 * paint a mask, check the render against the drawing, plan a day's budget, sit in on a review —
 * running on the page with the example project. Nothing is sent anywhere and no account is touched.
 * Server component: it hands each demo only the data it needs (model display names and prices,
 * never provider ids).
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
  { title: "Compare models", body: "Send one instruction to several models at once; the critic ranks what comes back." },
  { title: "Structured briefs", body: "Loose words become materials, light, weather, camera and mood — the building stays locked." },
  { title: "Presentation boards", body: "Lay versions out on a titled board for the client meeting." },
  { title: "Batch runs", body: "Queue several instructions across a project in one go." },
  { title: "From your CAD", body: "Render straight from the viewport with a personal API token." },
];

export function Features({ data }: { data: PublicSiteData }) {
  const plans = data.plans.map((p) => ({ label: p.label, dailyCapUsd: p.dailyCapUsd }));
  return (
    <section id="features" className="cv-section scroll-mt-16 px-5 py-24 sm:px-8 sm:py-36">
      <div className="mx-auto max-w-[1200px]">
        <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">The studio, hands-on</p>
        <h2 className="mt-3 max-w-3xl text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-cerion-paper sm:text-6xl">
          Don&apos;t read about it. Try it.
        </h2>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/60 sm:text-lg">
          Five things that set Cerion apart, running right here on an example project. No account, and nothing you do leaves your browser.
        </p>

        <div className="mt-12 grid gap-4 lg:grid-cols-12">
          <Card
            className="lg:col-span-7"
            eyebrow="Branch any version"
            title="A project is a tree, not a folder."
            body="Every version keeps the instruction that made it and the version it grew from. Start the next idea from any of them — nothing is overwritten."
          >
            <VersionTree />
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
            eyebrow="Checked against your drawing"
            title="Same lines, any light."
            body="The structural models keep your geometry in place, and every render is scored for consistency with its source."
          >
            <GeometryCheck />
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
