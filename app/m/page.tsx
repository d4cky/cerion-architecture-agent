import type { Metadata } from "next";
import { StageTheme, STAGE_THEME_SCRIPT } from "@/components/brand/StageTheme";
import { PhoneHeader } from "@/components/phone/PhoneHeader";
import { DeviceNotice } from "@/components/phone/DeviceNotice";
import { Pricing, Workflows } from "@/components/landing/Sections";
import { SiteFooter } from "@/components/site/SiteFooter";
import { getPublicSiteData } from "@/lib/landing/publicData";
import { accessMode } from "@/lib/landing/launch";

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

// The landing page phones get at "/" (the middleware rewrites to it; lib/auth/routePolicy.ts). No
// scroll story, no studio replica, no 3D: still renders from the same example project, the plans,
// and a way to get the link onto a tablet or computer. Cached like the full landing.
export const revalidate = 300;

/** A landing image as <picture>: AVIF where one exists, WebP otherwise. */
function Pic({ src, alt, avif = true, eager = false, className = "" }: { src: string; alt: string; avif?: boolean; eager?: boolean; className?: string }) {
  return (
    <picture>
      {avif && <source srcSet={`/landing/${src}.avif`} type="image/avif" />}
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

type Shot = { src: string; label: string; avif?: boolean };

const STAGES: Shot[] = [
  { src: "hero/sketch", label: "Sketch" },
  { src: "hero/massing", label: "Massing" },
  { src: "hero/materials", label: "Materials" },
  { src: "hero/render", label: "Render" },
];

const FEATURES: { title: string; body: string; shots: Shot[] }[] = [
  {
    title: "Revise it in words",
    body: "Type “make it dusk” and the same building comes back at dusk. Every version is kept.",
    shots: [
      { src: "demo/day-thumb", label: "Day", avif: false },
      { src: "demo/dusk-thumb", label: "“Make it dusk”", avif: false },
    ],
  },
  {
    title: "Change only what you paint",
    body: "Brush over the cladding, pick a material, and nothing outside the mask moves.",
    shots: [
      { src: "demo/charred-thumb", label: "Charred timber", avif: false },
      { src: "demo/clad-corten-thumb", label: "Corten", avif: false },
    ],
  },
  {
    title: "It keeps your geometry",
    body: "Structural renders follow your lines and massing instead of redrawing the building.",
    shots: [{ src: "demo/lines", label: "From line drawing" }],
  },
  {
    title: "Compare models, keep the best",
    body: "Run one brief on several models, see a quality score for each, and promote the winner.",
    shots: [
      { src: "demo/golden-thumb", label: "Golden hour", avif: false },
      { src: "demo/blue-hour-thumb", label: "Blue hour", avif: false },
    ],
  },
  {
    title: "Review with your client",
    body: "Share one link. Your client pins comments on the render and approves the version — on their phone, too.",
    shots: [{ src: "demo/aerial", label: "Shared for review" }],
  },
];

export default async function PhoneLandingPage() {
  const data = await getPublicSiteData();
  const mode = accessMode(data);
  const action = mode === "waitlist" ? "join the waitlist" : mode === "open" ? "get started" : "sign in";

  return (
    <div className="stage-page stage-surface min-h-screen bg-cerion-stage text-cerion-paper">
      <script dangerouslySetInnerHTML={{ __html: STAGE_THEME_SCRIPT }} />
      <StageTheme />
      <PhoneHeader pricing />
      <main id="main">
        <section className="px-5 pb-10 pt-4">
          <p className="font-display text-[11px] uppercase tracking-[0.24em] text-cerion-accent">AI rendering for architects</p>
          <h1 className="mt-3 text-balance text-[2.25rem] font-semibold leading-[1.04] tracking-[-0.02em]">From sketch to finished render.</h1>
          <p className="mt-4 text-pretty text-base leading-relaxed text-white/60">
            Cerion turns a sketch, a massing model or a brief into an architectural render — then lets you revise it in words and
            keeps every version.
          </p>
          <figure className="mt-7">
            <div className="overflow-hidden rounded-xl ring-1 ring-white/10">
              <Pic src="hero/render" alt="The finished render of a lakeside pavilion" eager className="aspect-[16/10]" />
            </div>
            {/* How it got there: the same four stages the full landing scrolls through, as stills. */}
            <ol className="mt-2 grid grid-cols-4 gap-1.5">
              {STAGES.map((s, i) => (
                <li key={s.src}>
                  <div className={`overflow-hidden rounded-md ring-1 ${i === STAGES.length - 1 ? "ring-cerion-accent" : "ring-white/10"}`}>
                    <Pic src={s.src} alt={s.label} className="aspect-[16/10]" />
                  </div>
                  <p className="mt-1 text-center text-[10px] text-white/55">{s.label}</p>
                </li>
              ))}
            </ol>
          </figure>
          <DeviceNotice action={action} className="mt-7" />
        </section>

        <section className="border-t border-white/[0.06] px-5 py-12">
          <p className="font-display text-[11px] uppercase tracking-[0.2em] text-cerion-accent">What it does</p>
          <ul className="mt-6 space-y-10">
            {FEATURES.map((f) => (
              <li key={f.title}>
                <div className={`grid gap-2 ${f.shots.length > 1 ? "grid-cols-2" : ""}`}>
                  {f.shots.map((s) => (
                    <figure key={s.src} className="relative overflow-hidden rounded-lg ring-1 ring-white/10">
                      <Pic src={s.src} alt={s.label} avif={s.avif ?? true} className="aspect-video" />
                      <figcaption className="absolute bottom-1.5 left-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white">
                        {s.label}
                      </figcaption>
                    </figure>
                  ))}
                </div>
                <h2 className="mt-4 text-xl font-semibold tracking-tight">{f.title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-white/60">{f.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <Workflows />
        <Pricing data={data} phone />

        <section className="border-t border-white/[0.06] px-5 py-14">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">Your next revision is one sentence away.</h2>
          <DeviceNotice action={action} className="mt-6" />
        </section>
      </main>
      <SiteFooter base="" phone />
    </div>
  );
}
