import { CerionMark } from "@/components/brand/CerionMark";
import { WORKFLOW_MODES, WORKFLOW_ORDER } from "@/lib/studio/modeConfig";
import { MODEL_SPECS } from "@/lib/engine/models/registry";
import type { PublicSiteData } from "@/lib/landing/publicData";

// Server-rendered sections after the scroll story. No client JS — plain anchors rather than
// next/link on purpose: a next/link reference from a server component made Next attach the signed-in
// app's layout chunks to this page (model registry included), a lot of JS for a public page.

const LOCKED: Record<string, string> = {
  photoreal_edit: "Keeps the building. Changes materials, light, details.",
  lineart_render: "Keeps every line. Adds material and light.",
  massing_render: "Keeps volumes and camera. Generates everything else.",
  text_to_image: "Starts from nothing but words.",
};

export function Workflows() {
  return (
    <section id="workflows" className="cv-section scroll-mt-16 border-t border-white/[0.06] px-5 py-28 sm:px-8 sm:py-36">
      <div className="mx-auto max-w-[1200px]">
        <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">Four ways in</p>
        <h2 className="mt-3 max-w-3xl text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-cerion-paper sm:text-6xl">
          Architects think in workflows. So does Cerion.
        </h2>
        <ol className="mt-14 divide-y divide-white/[0.07] border-y border-white/[0.07]">
          {WORKFLOW_ORDER.map((k, i) => (
            <li key={k} className="grid gap-3 py-7 sm:grid-cols-[4rem_minmax(0,1fr)_minmax(0,1fr)] sm:items-baseline sm:gap-8">
              <span className="font-display text-sm text-white/35">0{i + 1}</span>
              <h3 className="text-2xl font-semibold tracking-tight text-cerion-paper sm:text-3xl">{WORKFLOW_MODES[k].label}</h3>
              <div>
                <p className="text-base leading-relaxed text-white/65">{WORKFLOW_MODES[k].description}</p>
                <p className="mt-2 text-sm text-cerion-accent/90">{LOCKED[k]}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const fmt = (n: number) => `$${n.toFixed(2)}`;

export function Pricing({ data }: { data: PublicSiteData }) {
  const active = MODEL_SPECS.filter((m) => m.status !== "retired");
  const cheapest = Math.min(...active.map((m) => m.costUsd));
  const priciest = Math.max(...active.map((m) => m.costUsd));
  return (
    <section id="pricing" className="cv-section scroll-mt-16 border-t border-white/[0.06] px-5 py-28 sm:px-8 sm:py-36">
      <div className="mx-auto max-w-[1200px]">
        <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">Usage</p>
        <h2 className="mt-3 max-w-3xl text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-cerion-paper sm:text-6xl">
          A daily budget, not a meter you can&apos;t read.
        </h2>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/60 sm:text-lg">
          Each plan comes with a daily rendering budget. A render costs between {fmt(cheapest)} and {fmt(priciest)} depending on the model — the studio shows the
          price before you press Generate, and what&apos;s left after. It resets at midnight UTC.
        </p>

        <div className="mt-14 grid gap-px overflow-hidden rounded-2xl bg-white/[0.07] ring-1 ring-white/[0.07] md:grid-cols-2">
          {data.plans.map((p) => (
            <div key={p.tier} className="bg-cerion-stage p-7 sm:p-9">
              <p className="font-display text-sm uppercase tracking-[0.18em] text-white/50">{p.label}</p>
              <p className="mt-4 text-5xl font-semibold tracking-tight text-cerion-paper tabular-nums">
                {p.dailyCapUsd === null ? "No limit" : fmt(p.dailyCapUsd)}
                {p.dailyCapUsd !== null && <span className="ml-2 text-base font-normal text-white/45">per day</span>}
              </p>
              {p.dailyCapUsd !== null && (
                <p className="mt-2 text-sm text-white/55">
                  ≈ {Math.floor(p.dailyCapUsd / cheapest)} standard renders, or {Math.floor(p.dailyCapUsd / priciest)} on the most detailed model
                </p>
              )}
              {p.description && <p className="mt-6 text-base text-white/70">{p.description}</p>}
            </div>
          ))}
        </div>

        <ul className="mt-10 grid gap-6 text-sm text-white/60 sm:grid-cols-3">
          <li><span className="block font-medium text-cerion-paper">Checked before it runs.</span>A render that doesn&apos;t fit today&apos;s budget is stopped before it costs anything.</li>
          <li><span className="block font-medium text-cerion-paper">Failed renders are free.</span>If a model rejects the job, the reservation is released.</li>
          <li><span className="block font-medium text-cerion-paper">Your own ceiling.</span>Set a lower daily limit yourself, or pause spending entirely.</li>
        </ul>
      </div>
    </section>
  );
}

export function FinalCta({ data }: { data: PublicSiteData }) {
  const waitlist = !data.autoApprove;
  return (
    <section className="cv-section relative overflow-hidden border-t border-white/[0.06] px-5 py-32 sm:px-8 sm:py-44">
      <div className="mx-auto flex max-w-[1200px] flex-col items-start gap-8">
        <CerionMark size={56} tone="dark" />
        <h2 className="max-w-4xl text-balance text-5xl font-semibold leading-[1.02] tracking-[-0.025em] text-cerion-paper sm:text-7xl">
          Your next revision is one sentence away.
        </h2>
        {data.signupsOpen ? (
          <div className="flex flex-wrap items-center gap-3">
            <a href="/signup" className="inline-flex h-12 items-center rounded-md bg-cerion-accent px-6 text-base font-semibold text-white transition-colors hover:bg-cerion-accent-dark">
              {waitlist ? "Request access" : "Create your studio"}
            </a>
            <a href="/login" className="inline-flex h-12 items-center rounded-md border border-white/15 px-6 text-base font-semibold text-cerion-paper transition-colors hover:bg-white/[0.05]">
              Log in
            </a>
            {waitlist && <p className="w-full text-sm text-white/45">We&apos;re letting studios in gradually — your account is created now and opened as soon as it&apos;s approved.</p>}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-base text-white/60">New sign-ups are paused for now.</p>
            <a href="/login" className="inline-flex h-12 items-center rounded-md border border-white/15 px-6 text-base font-semibold text-cerion-paper hover:bg-white/[0.05]">
              Members log in
            </a>
          </div>
        )}
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-white/[0.06] px-5 py-10 sm:px-8">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-6 text-sm text-white/45">
        <div className="flex items-center gap-2.5 text-cerion-paper">
          <CerionMark size={22} tone="dark" />
          <span className="font-display">Cerion</span>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
          <a href="#product" className="hover:text-white/80">Product</a>
          <a href="#features" className="hover:text-white/80">Features</a>
          <a href="#tech" className="hover:text-white/80">How it works</a>
          <a href="#pricing" className="hover:text-white/80">Pricing</a>
          <a href="/login" className="hover:text-white/80">Log in</a>
          <a href="/signup" className="hover:text-white/80">Sign up</a>
          <a href="/terms" className="hover:text-white/80">Terms</a>
          <a href="/privacy" className="hover:text-white/80">Privacy</a>
        </nav>
        <p>© {new Date().getFullYear()} Cerion</p>
      </div>
    </footer>
  );
}
