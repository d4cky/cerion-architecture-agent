import { PixelReveal } from "@/components/brand/PixelReveal";

/**
 * Right-hand panel on the auth screens: a render resolving pass by pass inside the studio's own
 * viewport chrome (version tag, workflow, QC score). Stills are rendered from the landing page's
 * scene by scripts/landing/render-stills.mjs, so the auth screens and the site show one building.
 */
export function AuthVisual() {
  return (
    <div className="absolute inset-0">
      <PixelReveal
        src="/landing/stills/render-portrait.webp"
        alt="An architectural render of a timber-screened building at dusk, produced in Cerion."
        className="absolute inset-0"
        passMs={110}
        delayMs={250}
        priority
      />
      {/* Legibility veil for the chrome; the render stays the subject. */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-cerion-stage/85 via-transparent to-cerion-stage/30" />

      <div className="absolute left-6 right-6 top-6 flex items-center justify-between font-display text-[11px] uppercase tracking-[0.14em] text-white/70">
        <span className="rounded-[3px] border border-white/15 bg-black/30 px-2 py-1 backdrop-blur-sm">v3 · Refine a render</span>
        <span className="rounded-[3px] bg-cerion-accent px-2 py-1 text-white">QC 0.91</span>
      </div>

      <div className="absolute bottom-8 left-8 right-8">
        <p className="font-display text-xs uppercase tracking-[0.18em] text-cerion-accent">Revision 3 of a massing model</p>
        <p className="mt-3 max-w-md text-balance text-2xl font-medium leading-snug text-cerion-paper">
          “Timber screen on the upper floors, dusk light, keep the massing exactly as drawn.”
        </p>
        <div className="mt-5 flex items-center gap-2" aria-hidden>
          {["Massing", "v1", "v2", "v3"].map((v, i) => (
            <span
              key={v}
              className={`rounded-[3px] px-2 py-1 font-display text-[10px] uppercase tracking-[0.12em] ${
                i === 3 ? "bg-cerion-paper text-cerion-stage" : "border border-white/15 text-white/60"
              }`}
            >
              {v}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
