import { MODEL_SPECS } from "@/lib/engine/models/registry";
import { MIN_TRAINING_IMAGES } from "@/lib/flywheel/cohorts";
import { DUSK_CANDIDATES, V1, V2, V4 } from "@/lib/landing/session";
import { QC_DIMENSIONS } from "@/lib/landing/tech";
import { RenderImage } from "@/components/landing/studio/RenderImage";

/**
 * The studio, feature by feature — a bento of what the product actually does, each tile drawn with
 * the real renders and figures of the replayed session. Server-rendered; the only client code is
 * the image component.
 */
const fill = MODEL_SPECS.find((m) => m.id === "fal-ai/flux-lora-fill");

function Tile({ className = "", eyebrow, title, body, children }: { className?: string; eyebrow: string; title: string; body: string; children: React.ReactNode }) {
  return (
    <article className={`group flex flex-col overflow-hidden rounded-2xl bg-white/[0.03] ring-1 ring-white/[0.07] transition-colors hover:bg-white/[0.05] ${className}`}>
      <div className="relative min-h-[180px] flex-1 overflow-hidden">{children}</div>
      <div className="p-6">
        <p className="font-display text-[11px] uppercase tracking-[0.2em] text-cerion-accent">{eyebrow}</p>
        <h3 className="mt-2 text-xl font-semibold tracking-tight text-cerion-paper">{title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-white/55">{body}</p>
      </div>
    </article>
  );
}

export function Features() {
  return (
    <section id="features" className="scroll-mt-16 px-5 py-28 sm:px-8 sm:py-36">
      <div className="mx-auto max-w-[1200px]">
        <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">The studio</p>
        <h2 className="mt-3 max-w-3xl text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-cerion-paper sm:text-6xl">
          Everything between the first sketch and the client meeting.
        </h2>

        <div className="mt-14 grid auto-rows-auto gap-4 lg:grid-cols-6">
          {/* Revise in words — the core loop, with the session's real v1 → v2. */}
          <Tile
            className="lg:col-span-4 lg:row-span-2"
            eyebrow="Revise in words"
            title="Say what should change. Keep everything else."
            body="Each instruction edits the version you're on — the building, the camera and the composition stay put. No re-rolling from scratch, no prompt engineering."
          >
            <div className="grid h-full min-h-[300px] grid-cols-2 gap-px bg-white/[0.06]">
              <figure className="relative">
                <RenderImage id={V1.id} alt={V1.title} lazy className="absolute inset-0" />
                <figcaption className="absolute left-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">{V1.label}</figcaption>
              </figure>
              <figure className="relative">
                <RenderImage id={V2.id} alt={V2.title} lazy className="absolute inset-0" />
                <figcaption className="absolute left-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
                  {V2.label} · QC {V2.qc?.toFixed(2)}
                </figcaption>
              </figure>
            </div>
            <p className="absolute inset-x-4 bottom-4 rounded-xl bg-cerion-stage/85 px-4 py-3 text-sm text-cerion-paper ring-1 ring-white/10 backdrop-blur-md">
              <span className="mr-2 font-display text-[11px] uppercase tracking-[0.16em] text-cerion-accent">Instruction</span>“{V2.typed}”
            </p>
          </Tile>

          {/* Compare models — the dusk run's two real candidates. */}
          <Tile
            className="lg:col-span-2"
            eyebrow="Compare models"
            title="Two models, one click, keep the winner."
            body="Run the same instruction through several models at once. Each is scored; you promote the one you'd send."
          >
            <div className="grid h-full grid-cols-2 gap-px bg-white/[0.06]">
              {DUSK_CANDIDATES.map((c, i) => (
                <figure key={c.id} className="relative min-h-[180px]">
                  <RenderImage id={c.id} alt={`${c.title} — ${c.modelLabel}`} thumb lazy className="absolute inset-0" />
                  <figcaption
                    className={`absolute inset-x-2 bottom-2 truncate rounded-md px-2 py-1 text-[11px] font-semibold ${i === 0 ? "bg-emerald-600 text-white" : "bg-black/60 text-white/80"}`}
                  >
                    {c.modelLabel}
                    {i === 0 ? ` · QC ${c.qc?.toFixed(2)} · Best` : ""}
                  </figcaption>
                </figure>
              ))}
            </div>
          </Tile>

          {/* Scored — the five QC dimensions. */}
          <Tile
            className="lg:col-span-2"
            eyebrow="Checked"
            title="Scored before it reaches you."
            body="A vision model grades every result against what you asked. It ranks; it never quietly re-runs a render on your budget."
          >
            <div className="flex h-full items-center justify-center gap-6 p-6">
              <QcGauge score={V4.qc ?? 0} />
              <ul className="space-y-1.5 text-[11px] text-white/60">
                {QC_DIMENSIONS.map((d) => (
                  <li key={d.key} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-[1px] bg-emerald-500" />
                    {d.label}
                  </li>
                ))}
              </ul>
            </div>
          </Tile>

          {/* Masked edits. */}
          <Tile
            className="lg:col-span-2"
            eyebrow="Masked edits"
            title="Paint over one part. Change only that."
            body={`Mask a region and ${fill?.label ?? "Surgical Fill"} regenerates it alone — the rest of the image is untouched, pixel for pixel.`}
          >
            <div className="absolute inset-0">
              <RenderImage id={V4.id} alt={V4.title} thumb lazy className="absolute inset-0" />
              <div className="absolute left-[18%] top-[30%] h-[38%] w-[34%] rounded-md border-2 border-dashed border-cerion-accent bg-cerion-accent/15" />
              <span className="absolute left-[18%] top-[calc(30%-1.75rem)] rounded bg-cerion-accent px-1.5 py-0.5 text-[10px] font-semibold text-white">Only this</span>
            </div>
          </Tile>

          {/* 4K. */}
          <Tile
            className="lg:col-span-2"
            eyebrow="Enhance to 4K"
            title="Draft fast. Upscale the keeper."
            body="Explore at draft resolution; take the one you'll present to 4K. Upscaling a draft also tells Cerion you stand behind it."
          >
            <div className="absolute inset-0 grid grid-cols-2">
              {/* One render split down the middle: the draft (softened) and the 4K (sharp). */}
              <div className="relative overflow-hidden">
                <div className="absolute inset-0 w-[200%] [filter:blur(1.6px)_saturate(0.85)]">
                  <RenderImage id={V4.id} alt="" thumb lazy className="absolute inset-0" />
                </div>
                <span className="absolute left-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white/80">Draft</span>
              </div>
              <div className="relative overflow-hidden border-l-2 border-cerion-accent">
                <RenderImage id={V4.id} alt="" lazy className="absolute inset-0 !w-[200%] -translate-x-1/2" />
                <span className="absolute right-2 top-2 rounded bg-cerion-accent px-1.5 py-0.5 text-[10px] font-semibold text-white">4K</span>
              </div>
            </div>
          </Tile>

          {/* Style model. */}
          <Tile
            className="lg:col-span-2"
            eyebrow="Your house style"
            title="It learns how your practice draws."
            body={`Renders you approve — or take to 4K — become training data. From ${MIN_TRAINING_IMAGES}, Cerion can train a style model for your practice, so new renders start in your look.`}
          >
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6">
              <div className="flex gap-1" aria-hidden>
                {Array.from({ length: MIN_TRAINING_IMAGES }, (_, i) => (
                  <span key={i} className={`h-6 w-4 rounded-[2px] ${i < 7 ? "bg-cerion-paper" : "bg-white/10"} ${i === 6 ? "!bg-cerion-accent" : ""}`} />
                ))}
              </div>
              <p className="font-display text-[11px] uppercase tracking-[0.2em] text-white/45">7 of {MIN_TRAINING_IMAGES} endorsed · then train</p>
            </div>
          </Tile>

          {/* Review together. */}
          <Tile
            className="lg:col-span-3"
            eyebrow="Review together"
            title="Comments on the image. Cursors in the room."
            body="Shared workspaces with live presence, comments pinned to the render, and read-only links for clients — no account needed to review."
          >
            <div className="absolute inset-0">
              <RenderImage id={V2.id} alt="" thumb lazy className="absolute inset-0" />
              <div className="absolute inset-0 bg-black/20" />
              <Pin n={1} x="28%" y="42%" text="Warmer oak here?" />
              <Pin n={2} x="66%" y="30%" text="Keep this glazing" />
              <Cursor x="52%" y="62%" name="Anna" tone="bg-sky-500" />
              <Cursor x="80%" y="70%" name="You" tone="bg-cerion-accent" />
            </div>
          </Tile>

          {/* CAD. */}
          <Tile
            className="lg:col-span-3"
            eyebrow="From your CAD"
            title="Render straight from the viewport."
            body="A token-authenticated API takes a viewport capture and an instruction and returns a graded render — same models, same budget, same history as the studio."
          >
            <pre className="h-full overflow-x-auto p-6 font-mono text-[11px] leading-relaxed text-white/75 sm:text-[12px]">
              <span className="text-cerion-accent">POST</span> /api/headless/render{"\n"}
              <span className="text-white/40">Authorization:</span> Bearer {"<api token>"}{"\n\n"}
              {"{"}{"\n"}
              {"  "}<span className="text-sky-300">&quot;projectId&quot;</span>: <span className="text-emerald-300">&quot;ea84c054-…&quot;</span>,{"\n"}
              {"  "}<span className="text-sky-300">&quot;instruction&quot;</span>: <span className="text-emerald-300">&quot;dusk, oak battens, keep massing&quot;</span>,{"\n"}
              {"  "}<span className="text-sky-300">&quot;inputKind&quot;</span>: <span className="text-emerald-300">&quot;massing_render&quot;</span>,{"\n"}
              {"  "}<span className="text-sky-300">&quot;sourceImageB64&quot;</span>: <span className="text-emerald-300">&quot;…viewport…&quot;</span>{"\n"}
              {"}"}
            </pre>
          </Tile>
        </div>
      </div>
    </section>
  );
}

function QcGauge({ score }: { score: number }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 88 88" className="h-24 w-24 shrink-0" role="img" aria-label={`QC score ${score.toFixed(2)}`}>
      <circle cx="44" cy="44" r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="7" />
      <circle
        cx="44"
        cy="44"
        r={r}
        fill="none"
        stroke="#10b981"
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={`${c * score} ${c}`}
        transform="rotate(-90 44 44)"
      />
      <text x="44" y="49" textAnchor="middle" className="fill-cerion-paper font-display text-[18px]">
        {score.toFixed(2)}
      </text>
    </svg>
  );
}

function Pin({ n, x, y, text }: { n: number; x: string; y: string; text: string }) {
  return (
    <div className="absolute flex items-center gap-2" style={{ left: x, top: y }}>
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-cerion-accent text-[11px] font-bold text-white shadow-lg ring-2 ring-white">{n}</span>
      <span className="rounded-md bg-white px-2 py-1 text-[11px] font-medium text-neutral-800 shadow-lg">{text}</span>
    </div>
  );
}

function Cursor({ x, y, name, tone }: { x: string; y: string; name: string; tone: string }) {
  return (
    <div className="absolute" style={{ left: x, top: y }} aria-hidden>
      <svg width="16" height="20" viewBox="0 0 16 20" className="drop-shadow">
        <path d="M1 1 L1 16 L5 12.5 L8 19 L10.5 18 L7.7 11.6 L13 11.6 Z" fill="white" stroke="black" strokeWidth="1" />
      </svg>
      <span className={`ml-3 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white ${tone}`}>{name}</span>
    </div>
  );
}
