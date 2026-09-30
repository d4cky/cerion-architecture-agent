import { PixelReveal } from "@/components/brand/PixelReveal";
import { EXAMPLE_NOTE, imageFor, V4 } from "@/lib/landing/session";

/**
 * Right-hand panel on the auth screens: a render from the landing page's example project (no one's
 * account), resolving pass by pass inside the studio's own viewport chrome (version, model, QC).
 */
export function AuthVisual() {
  return (
    <div className="absolute inset-0">
      <PixelReveal
        src={imageFor(V4).full}
        alt={`“${V4.title}” — ${EXAMPLE_NOTE}`}
        className="absolute inset-0"
        passMs={110}
        delayMs={250}
        priority
      />
      {/* Legibility veil for the chrome; the render stays the subject. */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-cerion-stage/85 via-transparent to-cerion-stage/30" />

      <div className="absolute left-6 right-6 top-6 flex items-center justify-between font-display text-[11px] uppercase tracking-[0.14em] text-white/70">
        <span className="rounded-[3px] border border-white/15 bg-black/30 px-2 py-1 backdrop-blur-sm">{V4.label} · {V4.modelLabel}</span>
        <span className="rounded-[3px] bg-emerald-600 px-2 py-1 text-white">QC {V4.qc?.toFixed(2)}</span>
      </div>

      <div className="absolute bottom-8 left-8 right-8">
        <p className="font-display text-xs uppercase tracking-[0.18em] text-cerion-accent">{V4.title}</p>
        <p className="mt-3 max-w-md text-balance text-2xl font-medium leading-snug text-cerion-paper">“{V4.typed.split(". ")[0]}.”</p>
        <div className="mt-5 flex items-center gap-2" aria-hidden>
          {["Brief", "v1", "v2", "v3", "v4"].map((v, i) => (
            <span
              key={v}
              className={`rounded-[3px] px-2 py-1 font-display text-[10px] uppercase tracking-[0.12em] ${
                i === 4 ? "bg-cerion-paper text-cerion-stage" : "border border-white/15 text-white/60"
              }`}
            >
              {v}
            </span>
          ))}
        </div>
        <p className="mt-4 text-[11px] text-white/45">{EXAMPLE_NOTE}</p>
      </div>
    </div>
  );
}
