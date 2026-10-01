import type { Metadata } from "next";
import { Layers, Brush, ScanLine, Coins, Maximize2, MessageSquare } from "lucide-react";
import { StageTheme, STAGE_THEME_SCRIPT } from "@/components/brand/StageTheme";
import { PhoneHeader } from "@/components/phone/PhoneHeader";
import { PhoneCtaBar } from "@/components/phone/PhoneCtaBar";
import { RevisePlayground } from "@/components/phone/RevisePlayground";
import { SendLink } from "@/components/phone/SendLink";
import { WORKFLOW_MODES, WORKFLOW_ORDER } from "@/lib/studio/modeConfig";
import { getPublicSiteData, type PlanInfo } from "@/lib/landing/publicData";
import { accessMode, foundingOfferLine, type AccessMode } from "@/lib/landing/launch";

export const metadata: Metadata = {
  title: "Cerion — revise architecture at the speed of a sentence",
  description:
    "Turn a sketch, a massing model or a brief into a finished architectural render, revise it in words, compare models side by side, and keep every version.",
  openGraph: {
    title: "Cerion",
    description: "Revise architecture at the speed of a sentence.",
    images: [{ url: "/landing/hero/og.jpg", width: 1200, height: 630 }],
  },
};

// The landing page phones get at "/" (the middleware rewrites to it; lib/auth/routePolicy.ts).
// The full landing's story, told for a thumb: one picture that proves it, one thing to try, then
// short sections an architect scans: how it works, the four ways in, what's included, the price,
// and the questions people ask. Text sections, no boxes except the plans; one small client island
// (the playground). No studio replica, no 3D, no scroll story. Cached like the full landing.
export const revalidate = 300;

/** A landing image as <picture>: AVIF where one exists, WebP otherwise. */
function Pic({ src, alt, eager = false, className = "" }: { src: string; alt: string; eager?: boolean; className?: string }) {
  return (
    <picture>
      <source srcSet={`/landing/${src}.avif`} type="image/avif" />
      <img
        src={`/landing/${src}.webp`}
        alt={alt}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : undefined}
        decoding="async"
        className={`block w-full object-cover ${className}`}
      />
    </picture>
  );
}

function SectionTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <>
      <p className="font-display text-[11px] uppercase tracking-[0.2em] text-cerion-accent">{eyebrow}</p>
      <h2 className="mt-2 text-balance text-[1.75rem] font-semibold leading-[1.1] tracking-[-0.02em]">{title}</h2>
    </>
  );
}

const STEPS = [
  { title: "Bring what you have", body: "A sketch, a massing model screenshot, a photo of a render, or just a written brief." },
  { title: "Say what should change", body: "“Make it dusk.” “Re-clad it in corten.” Cerion changes that and keeps the building where it is." },
  { title: "Compare, pick, share", body: "Run several models side by side, keep every version, and send your client one link to comment and approve." },
];

const FEATURES = [
  { Icon: Layers, title: "Every version kept", body: "Each one remembers its instruction. Branch from any of them." },
  { Icon: Brush, title: "Change only what you paint", body: "Brush over the façade; nothing else moves." },
  { Icon: ScanLine, title: "Your drawing, held", body: "Every render is checked against your lines and flagged if it drifts." },
  { Icon: Coins, title: "Prices before you press", body: "Each run shows its credits up front." },
  { Icon: Maximize2, title: "4K when it's the one", body: "Explore at draft size, finish the keeper in 4K." },
  { Icon: MessageSquare, title: "Client review by link", body: "Comments pinned to the image, approval in one tap." },
];

/** What each workflow keeps fixed; the reason an architect picks one over another. */
const KEEPS: Record<string, string> = {
  photoreal_edit: "Keeps the building. Changes materials, light, details.",
  lineart_render: "Keeps every line. Adds material and light.",
  massing_render: "Keeps volumes and camera. Generates the rest.",
  text_to_image: "Starts from nothing but words.",
};

function planLine(p: PlanInfo): string {
  const tools = p.includedDaily ? ` + ${p.includedDaily} precision run${p.includedDaily === 1 ? "" : "s"} a day` : "";
  if (p.credits === null) return `Unlimited credits${tools}`;
  return p.creditPeriod === "once" ? `${p.credits} credits to try, never expire` : `${p.credits} credits a month${tools}`;
}

function planPrice(p: PlanInfo): { big: string; unit: string | null } {
  if (p.priceUsdMonth === null) return { big: "Custom", unit: null };
  if (p.priceUsdMonth === 0) return { big: "Free", unit: null };
  return { big: `$${p.priceUsdMonth}`, unit: "/month" };
}

function faq(mode: AccessMode, plans: PlanInfo[]): { q: string; a: string }[] {
  const trial = plans.find((p) => p.creditPeriod === "once" && p.credits !== null);
  const monthly = plans.find((p) => p.creditPeriod === "month" && p.credits !== null && p.priceUsdMonth);
  const credits = [
    "Every run shows its price in credits before you press Generate.",
    trial && `The trial comes with ${trial.credits} credits that never expire.`,
    monthly && `${monthly.label} refills ${monthly.credits} on the 1st of each month.`,
  ]
    .filter(Boolean)
    .join(" ");
  return [
    {
      q: "Can I use it on my phone?",
      a: "You can look around here, but the studio needs a bigger screen. Use a tablet or a computer: tap “Send me the link” to open it there.",
    },
    ...(mode === "waitlist"
      ? [{ q: "When do I get in?", a: `We let people in in small groups, in the order they joined, and you see your place in line after signing up. ${foundingOfferLine()}` }]
      : mode === "open"
        ? [{ q: "How do I start?", a: "Sign up on a tablet or computer and you're in straight away, with trial credits waiting." }]
        : []),
    { q: "What do I need to start?", a: "Any one of: a hand sketch or line drawing, a screenshot of your massing model, a photo of an existing render, or a written brief." },
    { q: "How do credits work?", a: credits },
    {
      q: "Who owns what I make?",
      a: "You own your uploads and, as far as the law allows, the renders made for you. Your work is never sold or shown to others; using it to improve Cerion's own models is a switch you can turn off.",
    },
  ];
}

export default async function PhoneLandingPage() {
  const data = await getPublicSiteData();
  const mode = accessMode(data);
  const trialCredits = data.plans.find((p) => p.creditPeriod === "once")?.credits ?? null;

  return (
    <div className="stage-surface min-h-screen bg-cerion-stage text-cerion-paper">
      <script dangerouslySetInnerHTML={{ __html: STAGE_THEME_SCRIPT }} />
      <StageTheme />
      <PhoneHeader />
      <main id="main">
        <section className="px-5 pt-6">
          <p className="font-display text-[11px] uppercase tracking-[0.2em] text-cerion-accent">AI renders for architects</p>
          <h1 className="mt-2 text-balance text-[2.5rem] font-semibold leading-[1.02] tracking-[-0.025em]">From sketch to finished render.</h1>
          <p className="mt-3 text-pretty text-base leading-relaxed text-white/60">Revise it in words, compare models side by side, keep every version.</p>
        </section>

        <figure className="relative mx-5 mt-6 overflow-hidden rounded-xl">
          <Pic src="phone/hero-split" alt="An architect's line drawing on the left, and the finished render Cerion made from it on the right" eager className="aspect-video" />
          <figcaption className="pointer-events-none absolute inset-x-3 bottom-2.5 flex justify-between text-[11px] font-medium text-white/85">
            <span>Your drawing</span>
            <span>Cerion</span>
          </figcaption>
        </figure>

        <ul className="mx-5 mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-white/55">
          {trialCredits !== null && <li>{trialCredits} free credits</li>}
          <li>No card to try</li>
          <li>Tablet &amp; computer</li>
        </ul>

        <section className="mt-14 px-5">
          <SectionTitle eyebrow="Try it" title="Revise at the speed of a sentence." />
          <div className="mt-5">
            <RevisePlayground />
          </div>
        </section>

        <section className="mt-16 px-5">
          <SectionTitle eyebrow="How it works" title="Three steps, no 3D skills." />
          <ol className="mt-6 space-y-6">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 font-display text-xs text-white/70">
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-semibold">{s.title}</h3>
                  <p className="mt-1 text-[15px] leading-relaxed text-white/60">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-16 px-5">
          <SectionTitle eyebrow="Four ways in" title="Start from wherever the project is." />
          <ul className="mt-5 divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {WORKFLOW_ORDER.map((k) => (
              <li key={k} className="py-4">
                <h3 className="font-semibold">{WORKFLOW_MODES[k].label}</h3>
                <p className="mt-1 text-sm leading-relaxed text-white/60">{WORKFLOW_MODES[k].description}</p>
                {KEEPS[k] && <p className="mt-1 text-[13px] text-cerion-accent/90">{KEEPS[k]}</p>}
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-16 px-5">
          <SectionTitle eyebrow="In the studio" title="Made for real projects." />
          <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-6">
            {FEATURES.map(({ Icon, title, body }) => (
              <li key={title}>
                <Icon aria-hidden className="h-5 w-5 text-cerion-accent" strokeWidth={1.75} />
                <h3 className="mt-2 text-[15px] font-semibold leading-snug">{title}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-white/55">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-16 px-5">
          <div className="grid grid-cols-2 gap-2">
            {[
              { src: "demo/dusk", label: "Model A · picked" },
              { src: "demo/blue-hour", label: "Model B" },
            ].map((c) => (
              <figure key={c.src} className="relative overflow-hidden rounded-lg">
                <Pic src={c.src} alt="" className="aspect-[4/5]" />
                <figcaption className="absolute left-1.5 top-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white/85 backdrop-blur-sm">
                  {c.label}
                </figcaption>
              </figure>
            ))}
          </div>
          <p className="mt-3 text-sm text-white/55">
            <span className="text-white/80">One instruction, two models, side by side.</span> The critic ranks them; you pick.
          </p>
        </section>

        <section id="pricing" className="mt-16 scroll-mt-4 px-5">
          <SectionTitle eyebrow={mode === "waitlist" ? "Launch pricing" : "Plans"} title="Simple, in credits." />
          <div className="mt-5 space-y-3">
            {data.plans.map((p) => {
              const price = planPrice(p);
              return (
                <div key={p.tier} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="text-lg font-semibold">{p.label}</h3>
                    <p className="shrink-0 tabular-nums">
                      <span className="text-2xl font-semibold">{price.big}</span>
                      {price.unit && <span className="text-sm text-white/50">{price.unit}</span>}
                    </p>
                  </div>
                  <p className="mt-1 text-sm text-white/60">{planLine(p)}</p>
                  {p.description && <p className="mt-1 text-[13px] text-white/45">{p.description}</p>}
                </div>
              );
            })}
          </div>
          {mode === "waitlist" && <p className="mt-3 text-sm leading-relaxed text-cerion-accent">{foundingOfferLine()}</p>}
        </section>

        <section className="mt-16 px-5">
          <SectionTitle eyebrow="Questions" title="Before you ask." />
          <div className="mt-4 divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {faq(mode, data.plans).map((f) => (
              <details key={f.q} className="group py-1">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-2 font-medium [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden className="text-xl leading-none text-white/40 transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="pb-4 text-[15px] leading-relaxed text-white/60">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mt-16 px-5 text-center">
          <h2 className="text-balance text-[1.75rem] font-semibold leading-[1.1] tracking-[-0.02em]">Open it where you draw.</h2>
          <p className="mx-auto mt-2 max-w-xs text-[15px] text-white/60">Cerion runs on tablets and computers. Send yourself the link and pick up there.</p>
          <SendLink className="mt-5 w-full" />
        </section>
      </main>

      <footer className="flex flex-wrap gap-x-5 gap-y-2 px-5 pb-32 pt-14 text-xs text-white/40">
        <a href="/terms">Terms</a>
        <a href="/privacy">Privacy</a>
        <a href="/contact">Contact</a>
        <span className="ml-auto">© {new Date().getFullYear()} Cerion</span>
      </footer>

      <PhoneCtaBar mode={mode} />
    </div>
  );
}
