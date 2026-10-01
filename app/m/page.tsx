import type { Metadata } from "next";
import { StageTheme, STAGE_THEME_SCRIPT } from "@/components/brand/StageTheme";
import { PhoneHeader } from "@/components/phone/PhoneHeader";
import { PhoneCtaBar } from "@/components/phone/PhoneCtaBar";
import { getPublicSiteData, type PlanInfo } from "@/lib/landing/publicData";
import { accessMode, foundingOfferLine } from "@/lib/landing/launch";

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
// Mobile-first rules: one message, one picture that proves it, three swipeable examples, the price,
// and a single action kept in the thumb zone. No boxes, no section labels, no studio replica, no 3D.
// Cached like the full landing.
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

const EXAMPLES = [
  { src: "demo/dusk", title: "Revise it in words", line: "“Make it dusk.” Same building, new light." },
  { src: "demo/clad-corten", title: "Change only what you paint", line: "Re-clad the façade. Nothing else moves." },
  { src: "demo/aerial", title: "Review with your client", line: "One link. They comment and approve." },
];

function planLine(p: PlanInfo): string {
  const tools = p.includedDaily ? ` + ${p.includedDaily} precision run${p.includedDaily === 1 ? "" : "s"} a day` : "";
  if (p.credits === null) return `Unlimited credits${tools}`;
  return p.creditPeriod === "once" ? `${p.credits} credits to try, never expire` : `${p.credits} credits a month${tools}`;
}

function planPrice(p: PlanInfo): string {
  if (p.priceUsdMonth === null) return "Custom";
  if (p.priceUsdMonth === 0) return "Free";
  return `$${p.priceUsdMonth}/mo`;
}

export default async function PhoneLandingPage() {
  const data = await getPublicSiteData();
  const mode = accessMode(data);

  return (
    <div className="stage-surface min-h-screen bg-cerion-stage text-cerion-paper">
      <script dangerouslySetInnerHTML={{ __html: STAGE_THEME_SCRIPT }} />
      <StageTheme />
      <PhoneHeader />
      <main id="main">
        <section className="px-5 pt-6">
          <h1 className="text-balance text-[2.5rem] font-semibold leading-[1.02] tracking-[-0.025em]">From sketch to finished render.</h1>
          <p className="mt-3 text-pretty text-base leading-relaxed text-white/60">AI renders for architects. Revise them in words, keep every version.</p>
        </section>

        <figure className="relative mx-5 mt-7 overflow-hidden rounded-xl">
          <Pic src="phone/hero-split" alt="An architect's line drawing on the left, and the finished render Cerion made from it on the right" eager className="aspect-video" />
          <figcaption className="pointer-events-none absolute inset-x-3 bottom-2.5 flex justify-between text-[11px] font-medium text-white/85">
            <span>Your drawing</span>
            <span>Cerion</span>
          </figcaption>
        </figure>

        <section aria-label="What it does" className="mt-12">
          <ul className="flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-5 px-5 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {EXAMPLES.map((e) => (
              <li key={e.src} className="w-[78%] shrink-0 snap-start">
                <Pic src={e.src} alt="" className="aspect-[4/3] rounded-xl" />
                <h2 className="mt-3 text-base font-semibold">{e.title}</h2>
                <p className="mt-0.5 text-sm text-white/55">{e.line}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="pricing" className="scroll-mt-4 px-5 pt-12">
          <h2 className="text-2xl font-semibold tracking-tight">Pricing</h2>
          <dl className="mt-3 divide-y divide-white/[0.08]">
            {data.plans.map((p) => (
              <div key={p.tier} className="flex items-baseline justify-between gap-4 py-3.5">
                <dt>
                  <span className="font-medium">{p.label}</span>
                  <span className="block text-sm text-white/55">{planLine(p)}</span>
                </dt>
                <dd className="shrink-0 text-lg font-semibold tabular-nums">{planPrice(p)}</dd>
              </div>
            ))}
          </dl>
          {mode === "waitlist" && <p className="mt-3 text-sm leading-relaxed text-cerion-accent">{foundingOfferLine()}</p>}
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
