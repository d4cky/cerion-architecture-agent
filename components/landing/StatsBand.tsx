import { WORKFLOW_MODES, WORKFLOW_ORDER } from "@/lib/studio/modeConfig";
import { productFacts } from "@/lib/landing/facts";

/**
 * The numbers band. Every figure is read from the product's own configuration at build time (the
 * model registry, the workflow list, the QC grader), so it can't go stale or be rounded up.
 */
export function StatsBand({ trialCredits = null }: { trialCredits?: number | null }) {
  const f = productFacts();
  const stats = [
    { value: String(f.models), label: "image models in one studio", note: f.modelLabels.join(" · ") },
    { value: String(f.workflows), label: "ways in", note: WORKFLOW_ORDER.map((k) => WORKFLOW_MODES[k].label).join(" · ") },
    { value: String(f.qcDimensions), label: "quality checks on every render", note: "Adherence · consistency · realism · artefacts · format" },
    trialCredits
      ? { value: trialCredits.toLocaleString("en-US"), label: "free credits to start", note: `About ${Math.floor(trialCredits / f.cheapestCredits)} draft renders. No card, no expiry` }
      : { value: String(f.cheapestCredits), label: "credits for a draft render", note: "Every run shows its credits before you press Generate" },
    { value: "0", label: "versions ever overwritten", note: "Every revision keeps its parent, prompt, model and score" },
  ];
  return (
    <section aria-label="Cerion in numbers" className="border-y border-white/[0.06] px-5 py-16 sm:px-8 sm:py-20">
      <dl className="mx-auto grid max-w-[1200px] grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-12 lg:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col">
            <dt className="order-2 mt-3 text-sm font-medium text-cerion-paper">{s.label}</dt>
            <dd className="order-1 flex items-end gap-2">
              <span aria-hidden className="mb-2 h-2.5 w-2.5 shrink-0 rounded-[1px] bg-cerion-accent" />
              <span className="font-display text-4xl leading-none tracking-tight text-cerion-paper tabular-nums xs:text-5xl lg:text-6xl">{s.value}</span>
            </dd>
            <dd className="order-3 mt-1.5 text-xs leading-relaxed text-white/45">{s.note}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
