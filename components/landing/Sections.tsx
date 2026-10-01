import { CerionMark } from "@/components/brand/CerionMark";
import { WORKFLOW_MODES, WORKFLOW_ORDER } from "@/lib/studio/modeConfig";
import { MODEL_SPECS } from "@/lib/engine/models/registry";
import type { PlanInfo, PublicSiteData } from "@/lib/landing/publicData";
import { accessMode, foundingOfferLine, primaryCta } from "@/lib/landing/launch";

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

/** A plan's price as the card shows it. */
function planPrice(p: PlanInfo): { big: string; unit: string | null } {
  if (p.priceUsdMonth === null) return { big: "Custom", unit: null };
  if (p.priceUsdMonth === 0) return { big: "Free", unit: null };
  return { big: `$${Number.isInteger(p.priceUsdMonth) ? p.priceUsdMonth : p.priceUsdMonth.toFixed(2)}`, unit: "per month" };
}

export function Pricing({ data, phone = false }: { data: PublicSiteData; /** The phone landing: no sign-up button. */ phone?: boolean }) {
  // Credit prices of the models the credits pay for; the precision tools run on the plan's allowance.
  const metered = MODEL_SPECS.filter((m) => m.status !== "retired" && !m.includedInPlan);
  const cheapest = Math.min(...metered.map((m) => m.credits));
  const priciest = Math.max(...metered.map((m) => m.credits));
  const waitlist = accessMode(data) === "waitlist";
  return (
    <section id="pricing" className="cv-section scroll-mt-16 border-t border-white/[0.06] px-5 py-28 sm:px-8 sm:py-36">
      <div className="mx-auto max-w-[1200px]">
        <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">{waitlist ? "Launch pricing" : "Plans"}</p>
        <h2 className="mt-3 max-w-3xl text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-cerion-paper sm:text-6xl">
          Credits you can count. Tools you don&apos;t have to.
        </h2>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/60 sm:text-lg">
          Every plan comes with credits. A render takes {cheapest} to {priciest} depending on the model, and the studio shows it before you press
          Generate. Structural line and massing renders, masked edits and 4K are part of Studio — no credits while the day&apos;s included runs last.
        </p>

        {waitlist && (
          <div className="mt-8 flex flex-col gap-4 rounded-xl border border-cerion-accent/30 bg-cerion-accent/[0.06] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <p className="max-w-2xl text-sm leading-relaxed text-white/75 sm:text-base">
              <span className="font-medium text-cerion-paper">Cerion is in private beta, and these are the plans at launch.</span>{" "}
              {foundingOfferLine()}
            </p>
            {!phone && (
              <a
                href="/signup"
                className="inline-flex h-11 shrink-0 items-center justify-center rounded-md bg-cerion-accent px-5 text-sm font-semibold text-white transition-colors hover:bg-cerion-accent-dark"
              >
                {primaryCta("waitlist")}
              </a>
            )}
          </div>
        )}

        <div className="mt-14 grid gap-px overflow-hidden rounded-2xl bg-white/[0.07] ring-1 ring-white/[0.07] md:grid-cols-2">
          {data.plans.map((p) => {
            const price = planPrice(p);
            return (
              <div key={p.tier} className="flex flex-col bg-cerion-stage p-7 sm:p-9">
                <p className="font-display text-sm uppercase tracking-[0.18em] text-white/50">{p.label}</p>
                <p className="mt-4 text-5xl font-semibold tracking-tight text-cerion-paper tabular-nums">
                  {price.big}
                  {price.unit && <span className="ml-2 text-base font-normal text-white/45">{price.unit}</span>}
                </p>
                <p className="mt-3 text-base font-medium text-cerion-paper">
                  {p.credits === null
                    ? "Unlimited credits"
                    : `${p.credits.toLocaleString("en-US")} credits ${p.creditPeriod === "once" ? "to start — they don't expire" : "every month"}`}
                </p>
                {p.credits !== null && (
                  <p className="mt-1 text-sm text-white/55">
                    ≈ {Math.floor(p.credits / cheapest)} draft renders, or {Math.floor(p.credits / priciest)} on the most detailed model
                  </p>
                )}
                <p className="mt-2 text-sm text-white/55">
                  {p.includedDaily === 0
                    ? "Precision tools use credits"
                    : `+ ${p.includedDaily === null ? "unlimited" : p.includedDaily} included precision-tool ${p.includedDaily === 1 ? "run" : "runs"} a day — structural models, masked edits, 4K`}
                </p>
                {p.description && <p className="mt-6 text-base text-white/70">{p.description}</p>}
              </div>
            );
          })}
        </div>

        <ul className="mt-10 grid gap-6 text-sm text-white/60 sm:grid-cols-2 lg:grid-cols-4">
          <li><span className="block font-medium text-cerion-paper">Precision tools included.</span>On Studio, line and massing renders, masked edits and 4K take no credits until the day&apos;s included runs are used.</li>
          <li><span className="block font-medium text-cerion-paper">Checked before it runs.</span>A render that doesn&apos;t fit your credits is stopped before it takes any.</li>
          <li><span className="block font-medium text-cerion-paper">Failed renders are free.</span>If a model rejects the job, its credits come back.</li>
          <li><span className="block font-medium text-cerion-paper">Fresh every month.</span>Studio credits refill on the 1st. The trial&apos;s credits never expire.</li>
        </ul>
      </div>
    </section>
  );
}

export function FinalCta({ data }: { data: PublicSiteData }) {
  const mode = accessMode(data);
  const waitlist = mode === "waitlist";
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
              {waitlist ? primaryCta(mode) : "Create your studio"}
            </a>
            <a href="/login" className="inline-flex h-12 items-center rounded-md border border-white/15 px-6 text-base font-semibold text-cerion-paper transition-colors hover:bg-white/[0.05]">
              Log in
            </a>
            {waitlist && (
              <p className="w-full max-w-2xl text-sm leading-relaxed text-white/50">
                We&apos;re letting studios in gradually: your account is created now and opens as soon as it&apos;s approved. {foundingOfferLine()}
              </p>
            )}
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
