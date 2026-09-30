import { TRACE, QC_DIMENSIONS } from "@/lib/landing/tech";
import { qcWeightsByWorkflow } from "@/lib/landing/facts";
import { MIN_TRAINING_IMAGES } from "@/lib/flywheel/cohorts";
import { TraceWaterfall } from "./tech/TraceWaterfall";
import { HouseStyle } from "./tech/HouseStyle";

/**
 * How it works, for the people who ask — in Cerion's own terms, never its suppliers'. Three pieces
 * built from the product's own code: the path one revision takes through the stack, the house-style
 * loop (its real threshold and schedule), and the grader's actual weights; then the guarantees.
 */
const DIM_TONE: Record<(typeof QC_DIMENSIONS)[number]["key"], string> = {
  adherence: "#ff5722",
  consistency: "#f2efea",
  realism: "#60a5fa",
  artifact_free: "#34d399",
  format: "#6b7280",
};

// What a studio handing Cerion client work needs to know — benefits, not vendors.
const TRUST = [
  { title: "Keys stay on our servers", body: "No credentials for any rendering service ever reach your browser." },
  { title: "Your projects are yours", body: "Projects and renders are locked to your account at the database level, not just in the app." },
  { title: "Links nobody can guess", body: "Renders live at random, unguessable addresses. Share links are read-only." },
  { title: "Credits checked server-side", body: "Your plan's credits are enforced where they can't be edited — before any job runs." },
  { title: "Two-factor sign-in", body: "Accounts with an authenticator must pass it on every new session." },
  { title: "Nothing is thrown away", body: "Every version, instruction and score is kept, so a decision can always be traced." },
];

export function UnderTheHood() {
  const workflows = qcWeightsByWorkflow();
  return (
    <section id="tech" className="cv-section scroll-mt-16 border-t border-white/[0.06] px-5 py-28 sm:px-8 sm:py-36">
      <div className="mx-auto max-w-[1200px]">
        <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">Under the hood</p>
        <h2 className="mt-3 max-w-3xl text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-cerion-paper sm:text-6xl">
          One sentence in. {TRACE.length} steps you never see.
        </h2>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/60 sm:text-lg">
          This is the path the revision you watched above took through the stack. Select a step to see what it does.
        </p>

        <div className="mt-12">
          <TraceWaterfall />
        </div>

        <div className="mt-24 grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center">
          <div>
            <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">House style</p>
            <h3 className="mt-3 text-balance text-3xl font-semibold leading-tight tracking-[-0.01em] text-cerion-paper sm:text-4xl">
              The studio learns your taste.
            </h3>
            <p className="mt-4 text-base leading-relaxed text-white/60">
              Approve a render or take it to 4K and it counts as endorsed. Once your studio has endorsed {MIN_TRAINING_IMAGES}, a style model trains
              overnight on those renders alone — no dataset to curate, nothing shared with other studios — and new drafts start from your look.
            </p>
          </div>
          <HouseStyle needed={MIN_TRAINING_IMAGES} />
        </div>

        <div className="mt-24 grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center">
          <div>
            <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">What &ldquo;good&rdquo; means</p>
            <h3 className="mt-3 text-balance text-3xl font-semibold leading-tight tracking-[-0.01em] text-cerion-paper sm:text-4xl">
              Graded for the job you&apos;re doing.
            </h3>
            <p className="mt-4 text-base leading-relaxed text-white/60">
              The grader scores five things, weighted per workflow: a revision lives or dies on keeping the building, a render from a brief on
              looking real. These are its actual weights.
            </p>
          </div>
          <div className="space-y-5 rounded-2xl bg-[#0e1115] p-6 ring-1 ring-white/[0.08] sm:p-8">
            {workflows.map((w) => (
              <div key={w.workflow}>
                <p className="mb-2 text-sm font-medium text-cerion-paper">{w.label}</p>
                <div className="flex h-7 overflow-hidden rounded-md" role="img" aria-label={w.weights.map((d) => `${d.label} ${Math.round(d.weight * 100)}%`).join(", ")}>
                  {w.weights
                    .filter((d) => d.weight > 0)
                    .map((d) => (
                      <span
                        key={d.key}
                        className="flex items-center justify-center overflow-hidden font-mono text-[10px] font-semibold text-black/70"
                        style={{ width: `${d.weight * 100}%`, background: DIM_TONE[d.key] }}
                      >
                        {d.weight >= 0.1 ? `${Math.round(d.weight * 100)}` : ""}
                      </span>
                    ))}
                </div>
              </div>
            ))}
            <ul className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1">
              {QC_DIMENSIONS.map((d) => (
                <li key={d.key} className="flex items-center gap-1.5 text-[11px] text-white/55">
                  <span className="h-2 w-2 rounded-[1px]" style={{ background: DIM_TONE[d.key] }} />
                  {d.label}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-24">
          <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">Built for client work</p>
          <ul className="mt-5 grid gap-px overflow-hidden rounded-2xl bg-white/[0.07] ring-1 ring-white/[0.07] sm:grid-cols-2 lg:grid-cols-3">
            {TRUST.map((t) => (
              <li key={t.title} className="bg-cerion-stage p-6">
                <p className="text-sm font-semibold text-cerion-paper">{t.title}</p>
                <p className="mt-1.5 text-sm text-white/55">{t.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
