# Design: Model Registry, Eval Harness & Market Differentiation

*Date: 2026-09-01 · Status: proposed, awaiting approval · Supersedes nothing*

## 0. The question this answers

> Should we add more models, or let users choose their own model?

**Neither, as posed.** Users already choose models — `GeneratorCard` ships a multi-select
picker and `selectAdapters()` honours an explicit `input.models` list. The real fork is
*curated catalog* vs *arbitrary fal endpoint*, and arbitrary loses on all three axes:

- **Technical** — a model here is not a string. `buildModelInput()` carries bespoke schema
  branches per model (Ideogram has no `image_urls`; Nano 422s on `aspect_ratio: "auto"`;
  flux-control-lora needs per-variant `control_lora_strength`). There is no universal fal
  input schema to generalise over.
- **Business** — unit economics ($0.03–$0.15 + $0.002 QC) are only knowable because the
  catalog is closed. "Supports every model" is a claim fal, Replicate and ComfyUI already win.
- **User** — our own code documents that free choice produces *worse* renders:
  flux-control-lora is opt-in "since they underperform as a blanket default"; depth is barred
  from photoreal edits "where it rebuilds the scene from depth". That routing knowledge is the
  product.

**Decision: keep the namespace closed; make adding a model cheap; prove and market the loop.**

**The operative concern, restated (2026-09-01):** the pressure is not catalog *breadth* — it is
*version drift*. `seedream/v4.5` becomes v5, Nano ships a successor, and we need to move to the
better model without breaking history, analytics, or saved presets. fal ids embed the version, so
**an upgrade is a new id, not a mutation of an existing one.** Part F is the direct answer to that;
Parts A and B are its prerequisites.

The strategic metric is not open-vs-closed. It is **how cheap is model #7?** Today it takes
**eight** coordinated edits — `MODELS`, `buildModelInput`, `ALL_ADAPTERS`, `proxyAllowlist`,
`shortModelName`, a cost constant, *plus two view-layer sites* (`isNano`/`isSeedream`/`isIdeogram`
in `lib/studio/generatorCard.ts` and the `showNanoPicker`/`showSeedreamPicker` branches in
`GeneratorCard`). That is the bottleneck this design removes.

## 0b. Scope of this document

This is a **strategy + design document covering eight workstreams**, not a single implementation
plan. It is deliberately broader than one plan should be, so implementation plans are written
**per phase**, not for the document as a whole:

- **Phases 0–3 (Parts A, B, C)** are engineering work and each gets its own implementation plan.
  Phase 0 is independently shippable and should not wait for the rest.
- **Part D (cohort)** is go-to-market execution, not a code plan. Its only engineering surface is
  cohort tagging and the LoRA-lift metric in D4.
- **Part E** is a roadmap of candidates, already researched in `docs/research/architect-analytics.md`.
  Only the histogram/false-colour item is proposed for near-term build.
- **Part F (version lifecycle)** is engineering, and is the highest-priority workstream after
  Phase 0 — it is the direct answer to "how do we stay on the newest models".
- **Part H (flywheel capture)** is a small engineering fix in front of the whole of Part D. Until
  it lands, the cohort has nothing to measure and the moat claim stays unprovable.

Do not attempt to execute this document end-to-end as one unit of work.

## 1. Confirmed decisions

| Decision | Choice |
|---|---|
| How new models are judged | Automated eval harness against a golden set |
| Where user flexibility lives | Curated studio + tier/flag-gated **Labs** shelf |
| Next growth milestone | Deepen with a 5–10 practice design-partner cohort |

## 2. Part A — Technical foundation

### A0. Fix the allowlist leak *(ships first, independent of everything else)*

**Verified defect.** `ALLOWED_MODEL_PREFIXES` matches with `pathname.includes(prefix)`, which
is broader than the catalog:

```
fal-ai/flux-lora-general-training  → allowed ✓  billable ✓  booked $0.05   (real cost: dollars)
fal-ai/bytedance/video-model-xyz   → allowed ✓  billable ✓  booked $0.15
```

Any approved, email-verified user can hand-craft a proxy POST to the **LoRA training endpoint**
or any `fal-ai/bytedance/*` model and have it booked at $0.05–$0.15 against their daily cap.
The studio UI cannot do this (the adapter intersect in `selectAdapters` blocks it), but the
proxy — not the UI — is the security boundary. This is the same class of hole as the
already-closed "proxy never records success cost": **cost understatement rather than
non-recording.**

**Fix.** Replace prefix matching with exact model ids plus their explicit queue-poll forms.

- `lib/fal/proxyAllowlist.ts`: match `pathname` against a set of exact submit ids and an
  explicit poll-path set, not `includes`.
- Keep `ALLOWED_REST_PATHS` (`/tokens/`, `/storage/upload/`) unchanged.
- Once A1 lands, both sets derive from the registry so they can never drift again.

**Tests.** Extend `lib/fal/__tests__/` and `app/api/fal/[[...path]]/__tests__/route.test.ts`:
training endpoint → 403; unknown `bytedance` path → 403; each of the 6 catalog models and each
of their poll paths → 200. These cases are the regression gate.

*Effort: small. Ship this week, on its own branch, ahead of the refactor.*

### A1. The declarative model registry

New directory `lib/engine/models/` — `registry.ts` plus one file per model.

```ts
export interface ModelSpec {
  id: string;                   // fal submit id
  pollPaths: string[];          // queue status/result path forms (allowlist source of truth)
  label: string;                // UI name — replaces the shortModelName if/else chain
  status: "stable" | "labs";    // drives the Labs shelf (Part C)
  costUsd: number;              // server-authoritative, single source of truth
  supports(t: InputType, hasSource: boolean): boolean;
  buildInput(input: GenerationInput): Record<string, unknown>;
  /** Per-model free-tier draft gate — replaces the hardcoded resolutionOk() in the proxy. */
  draftAllows?(body: unknown): boolean;
}
```

**What this deletes:**

| Today | After |
|---|---|
| if/else chain in `buildModelInput()` | each spec's own `buildInput` |
| if/else chain in `shortModelName()` | `spec.label` |
| hand-maintained `ALL_ADAPTERS` array | `Object.values(REGISTRY)` |
| family-fallback chain in `estimateCostForFalTarget()` | registry lookup |
| hand-kept `ALLOWED_MODEL_PREFIXES` | derived from `id` + `pollPaths` |
| model-specific `resolutionOk()` in the proxy | `spec.draftAllows` |

**Constraint honoured:** SPEC §6 promises "the orchestrator never changes." A `toAdapter(spec)`
function produces the existing `ModelAdapter` interface, so `orchestrator.ts` is untouched.

**Migration is behaviour-preserving.** Same 6 models, same costs, same request params. The
existing tests — `estimate-cost.test.ts`, `select-adapters.test.ts`, `output-params.test.ts`,
`spatial-adapters.test.ts` — are the proof, and must pass unchanged. Any test edit during this
step is a signal that behaviour drifted.

*Effort: medium. The risk is silent param drift; mitigate by not touching test files.*

### A2. Proxy hardening the registry makes possible

Two changes that are only safe once the registry exists:

1. **Unknown target → reject, not default.** `estimateCostForFalTarget()` currently falls back
   to "most expensive adapter" ($0.15). That is conservative only while the catalog is cheap;
   it stops being conservative the moment a model costs more than Nano. After A1 an unrecognised
   target cannot reach the ledger — the proxy 403s instead of guessing.
2. **Per-model draft gate.** Move `resolutionOk()` into `spec.draftAllows`, so a newly added
   model cannot silently bypass the draft/final split that SPEC §1 names as the cost model.

### A3. Model selection — keep the design, fix the state

**Reviewed 2026-09-01. Verdict: the design is right; three implementation issues.** The selection
model is genuinely good and the refactor must preserve it, not redesign it:

- Workflow-framed labels, never raw fal ids — consistent with `modeConfig.ts`
- Per-mode eligibility via `supports(inputKind, hasSourceImage)`, so the picker only ever offers
  models that can do the job
- Multi-select with an explicit **Pick best** vs **Compare** toggle
- Live cost estimate before running
- `mode` is *derived* (`comparing ? "quality" : "cost"`), not a second user control that could
  silently contradict the model picks
- `buildSubmitOptions` is shared by "run one" and "run all" — created specifically to stop the two
  copies drifting. Keep that property.

#### A3.1 — Silent selection swap in the concept workflow *(verified)*

`supports()` depends on `hasSourceImage`, which flips after the first render. Measured:

```
text_to_image, before first render : [nano-banana-pro/edit, ideogram/v2]
text_to_image, after  first render : [nano-banana-pro/edit, seedream/v4.5/edit]
user picked ideogram → next run actually uses: [seedream/v4.5/edit]
```

The routing is *correct* (Ideogram cannot edit), but the user's explicit pick is replaced with no
explanation. Fix is communication, not logic: when `validModelIds` drops a pinned model, say so in
the picker — *"Ideogram can't edit an existing render — switched to Seedream."*

#### A3.2 — "Keep at least one" guard is defeatable by stale ids *(verified)*

`toggleGeneratorModel` applies its `next.length > 0 ? next : g.modelIds` guard to the **raw**
`g.modelIds`, while the UI renders the **filtered** `validModelIds` set. When state holds a model
that is not supported in the current workflow, the guard passes while the visible selection empties:

```
raw state         : [seedream, ideogram]      (seedream stale in text_to_image/no-source)
shown as selected : [ideogram]
user deselects ideogram → raw [seedream], guard passes
filtered to supported   → []  → falls back to defaultModel
result: Nano Banana Pro appears selected — a model the user never picked
```

Reachable by: Refine a render → pick Seedream → switch to Concept from a brief → deselect the
visible model. Fix: run the guard against the filtered set, so the last *visible* model cannot be
deselected.

#### A3.3 — Model families are hardcoded in the view layer *(structural)*

`isNano` / `isSeedream` / `isIdeogram` do substring sniffing in `lib/studio/generatorCard.ts`, and
drive `showNanoPicker` / `showSeedreamPicker` in `GeneratorCard`. `defaultModel` and
`modeDefaultIds` sniff ids the same way. This is the fifth and sixth place model families are
inferred by substring, and it is why adding a model means touching the UI.

The registry absorbs it with two more spec fields:

```ts
controls: ("aspectRatio" | "seedreamSize")[];   // which secondary pickers to show
defaultFor?: InputType[];                       // which workflows this model leads
```

`showNanoPicker` becomes `spec.controls.includes("aspectRatio")`; `modeDefaultIds` becomes a
registry query. After this, adding model #7 touches **one file**.

#### A3.4 — Nit

`estimateLoopCost` omits `QC_COST_USD` ($0.002 per candidate), so the displayed estimate is low by
~$0.004 on a two-model compare. Immaterial to spend, but the number shown to users should be the
number they are charged.

**Tests.** `lib/studio/__tests__/generatorCard.test.ts` already covers this module — extend it with
the two verified cases above rather than adding a new file.

*Effort: small, and independent of A1 — A3.1 and A3.2 can ship with Phase 0 if wanted.*

## 3. Part B — The eval harness *(the "stay current" engine)*

This is the piece that converts model churn from a scramble into a 30-minute routine, and it
produces data no competitor has.

### B1. The golden set

~20 fixed inputs in `tests/golden/`, roughly 5 per workflow mode:

- `lineart_render` — real architectural line drawings
- `massing_render` — SketchUp/Rhino viewport captures
- `photoreal_edit` — existing renders needing material/lighting changes
- `text_to_image` — written briefs
- plus 3–4 masked-edit cases for the surgical loop

Each case carries: source image (or none), instruction, and a short rubric of what must be
preserved. **These are our architectural cases, not generic prompts** — that specificity is
what makes the resulting scorecards non-replicable by a competitor.

### B2. The runner

`npm run eval -- --model <id>` — follows the `scripts/engine-smoke.ts` precedent (tsx script,
server-side `FAL_KEY`, never in a browser bundle).

- Runs the golden set through one model spec
- Scores each output with the existing `gradeOutput()` (Gemini QC) — no new judging machinery
- Records QC score, cost, latency, failure rate
- Writes `evals/YYYY-MM-DD-<model>.{json,md}` — JSON for diffing, Markdown for reading

**Cost:** ~20 renders × ≤$0.15 + QC ≈ **$3–4 per model evaluated.** Operator-only (admin tier),
never reachable from the app.

### B3. Regression mode

`npm run eval -- --all --baseline evals/baseline.json`

Providers change weights behind a stable alias. This catches an *existing* model silently
degrading — a failure mode most teams never notice, and a genuinely differentiating capability
to be able to say we monitor.

### B4. The promotion rule *(written down, not vibes)*

- A candidate enters as `status: "labs"` only if it beats the incumbent on ≥1 workflow mode by a
  meaningful QC margin at ≤ incumbent cost.
- `labs` → `stable` requires either a set number of real user picks in comparison runs, or
  explicit operator sign-off after reviewing the scorecard.
- A `stable` model that regresses against baseline is demoted, not silently left in place.

*Threshold values (QC margin, pick count) to be set from the first baseline run — picking them
before we have real distributions would be invented precision.*

## 4. Part C — The Labs shelf

**No new infrastructure needed.** `feature_flags` already exists (migration
`0025_site_controls.sql`), is read by `lib/site/settings.ts`, live-syncs to open tabs via
`hooks/useSiteSettingsLive.ts`, and is operator-writable from the cerion-hub Control page.

- **Gating** — a `models_labs` flag plus tier check decides whether `status: "labs"` specs are
  offered. Operator can kill the whole shelf from cerion-hub without a deploy.
- **UI** — a separate group in the Models row of `GeneratorCard`, with a Labs chip and plain
  language: *"newer, less proven — compare before you rely on it."* No raw fal ids surface;
  `spec.label` still governs, consistent with the `modeConfig.ts` principle that users think in
  workflows, not ML.
- **Economics** — labs specs carry their own `costUsd` and are subject to the same cap. Consider
  restricting labs to `paid` tier so trial users cannot burn their $0.50 on unproven models.
- **Hygiene** — cap the shelf (~3 models) and expire entries after ~90 days, so it cannot become
  a dumping ground.

## 5. Part D — Design-partner cohort *(the growth half)*

### D1. The offer

5–10 architecture practices that do concept-stage visualisation, iterate a lot, and have a
recognisable house style. Free access while in the cohort, in exchange for:

- usage data
- a monthly 30-minute call
- permission to train a per-firm LoRA and use anonymised before/after work in case studies

### D2. Why the flywheel is the pitch

`lib/flywheel/` already trains per-firm LoRAs from winning renders, and `cohorts.ts` sets
`MIN_TRAINING_IMAGES = 10` with `HIGH_QC_THRESHOLD = 0.85`. **A firm needs only ~10 approved or
high-QC renders before it earns a LoRA that makes outputs look like their own work.** Cohorts
are org-scoped, so the asset accrues to the practice, not an individual.

That is a compounding, per-customer advantage that no model picker can offer — and it is
*already built*. Time-to-moat is a week of normal use, not a quarter.

### D3. The honesty gate

The Strategic Business Overview explicitly warns: *"Tránh các claim chưa ship như CAD bridge hay
moat đã được chứng minh"* — avoid claims like an already-proven moat. So the cohort's job is to
**prove it, then claim it**: measure whether firm-LoRA renders get approved at a higher rate
than base-model renders. Until that number exists, the flywheel is a feature, not a moat, and
should be described as one.

### D4. What to instrument

`events`, `render_versions` and the insights rollups already exist. Add cohort tagging and track:

- **iteration ratio** — renders per approved render (the core value metric: we claim to cut it)
- **time-to-first-approved**
- mode mix and per-firm winning model
- **LoRA lift** — approval rate before vs after the firm's LoRA goes `ready` (this is the case study)

## 6. Part E — Uniqueness: what a model picker cannot copy

Differentiation is the **loop**, not the model. Ranked by what already exists:

| Asset | State |
|---|---|
| Per-firm LoRA flywheel | Built · unproven → **prove via cohort** |
| Surgical mask + `paste_back` guarantee | Built · strong |
| Geometry lock / structural conditioning | Built · strong |
| QC-as-ranker with multi-model fan-out | Built |
| Batch compare | Built |

So "stay unique" is mostly **proving and marketing what has already shipped**, plus the eval
data. Net-new work should be limited to the honest wins already identified in
`docs/research/architect-analytics.md`:

- **Luminance histogram + RGB split + relative false-colour** — pure canvas maths on the output
  image, no backend, no extra model call. Labelled *relative luminance*, never lux/candela.
- **Depth estimate + segmentation → click-to-isolate** — feeds directly into the surgical mask
  loop that already exists. Highest strategic fit of anything in that doc.
- **"Render spec" provenance metadata** — declared sun/time, camera, key materials attached to a
  version. Honest ("here is what we asked for"), useful for client documents, zero simulation
  liability.

**Explicitly out of scope:** anything presented as calibrated daylight or compliance simulation.
That research doc's legal caveat stands — an AI render is not a PBR simulation.

## 6b. Part F — Model version lifecycle *(the sync problem)*

### F0. The gap right now *(web research, 2026-09-01)*

The catalog is a generation behind. Current fal endpoints and their real prices:

| Model | fal endpoint id | Price/image | Our catalog |
|---|---|---|---|
| Seedream 5.0 Pro | `fal-ai/bytedance/seedream/v5/pro/edit` | $0.0675 (≤1536²) / $0.135 (≤2048²) | — |
| Seedream 5.0 Lite | `fal-ai/bytedance/seedream/v5/lite/edit` | $0.035 | — |
| Nano Banana 2 | `fal-ai/nano-banana-2/edit` | $0.08 @1K | — |
| Seedream 4.5 | `fal-ai/bytedance/seedream/v4.5/edit` | $0.03 | **shipped** |
| Nano Banana Pro | `fal-ai/nano-banana-pro/edit` | up to $0.15 | **shipped, default** |
| Ideogram v2 | `fal-ai/ideogram/v2` | $0.08 | **shipped** |

**Verified against the live code:**

```
fal-ai/bytedance/seedream/v5/pro/edit   allowed ✓  booked $0.03  real $0.135  → UNDERCHARGED 4.5x
fal-ai/bytedance/seedream/v5/lite/edit  allowed ✓  booked $0.03  real $0.035  → UNDERCHARGED 1.2x
fal-ai/nano-banana-2/edit               allowed ✗  (prefix miss) real $0.08
```

Two live consequences:

1. **Seedream 5 Pro is already reachable through the proxy** — the `fal-ai/bytedance` prefix admits
   it — and books $0.03 against the daily cap for a render that costs up to $0.135. A **4.5× cap
   undercharge that exists today**, before anyone deliberately adds the model. This raises A0 from
   "a leak worth closing" to the most urgent item in the plan.
2. Both v5 endpoints label as **"Seedream 4.5"** in the timeline, viewport and insights — F2's
   collision, no longer hypothetical.

**Margin consequence — model choice is a pricing decision, not only a quality one.**

| Default pair (quality mode, 2 models + QC) | Cost/loop | Trial cap $0.50/day | Paid cap $5/day |
|---|---|---|---|
| Today: Nano Banana Pro + Seedream 4.5 | $0.184 | 2.7 loops | 27 loops |
| Modernized: Nano Banana 2 + Seedream 5 Lite | $0.119 | **4.2 loops** | **42 loops** |

A ~35% cut in cost per loop, for models that are *newer*, not older. At the $29/month the market
charges (Part G), a 70% gross margin allows ~47 loops/month today versus ~73 after. For a user
whose whole workflow is iteration, that difference is the product.

*Caveat: these are list prices from vendor and third-party pages, and the quality claim is
unverified for architectural work. Which pair actually wins is exactly what the Part B eval decides
— this table sizes the prize, it does not award it.*

### F1. The governing fact

fal ids embed the version: `fal-ai/bytedance/seedream/v4.5/edit`. **Upgrading is adding a new id,
never editing an old one.** Everything below follows from that. It is good news — history stays
truthful by default — but it means the *label*, *cost*, and *analytics* attached to an old id must
survive forever, even after the model is gone.

### F2. Label collision — verified, and it fires the day you add v5

`shortModelName` matches by substring, so future versions inherit the current version's name:

```
fal-ai/bytedance/seedream/v5/edit   ->  "Seedream 4.5"     ← wrong
fal-ai/ideogram/v3                  ->  "Ideogram v2"      ← wrong
fal-ai/nano-banana-pro-2/edit       ->  "Nano Banana Pro"  ← ambiguous
```

This is not cosmetic. `shortModelName` is read by `RenderViewport`, `VersionTimeline`,
`ImageAnalysisPanel`, and the insights/usage rollups aggregate on `model_used`. Adding a version
while the substring chain stands would **merge two models under one label in the very analytics
used to decide which model wins** — corrupting the data Part B exists to produce.

Fix: the registry keys `label` to the **exact** id. No substring inference, ever.

### F3. Registry lifecycle states

Extend `ModelSpec.status`:

```ts
status: "stable" | "labs" | "retired";
supersededBy?: string;   // the id that replaces this one
supersedes?: string;     // the id this one replaces
```

**Retired specs are never deleted.** They stay in the registry so historical rows keep a correct
label and cost, while being unselectable. The selection path already handles this — `validModelIds`
filters unknown ids and `lib/studio/__tests__/generatorCard.test.ts` covers it with
`fal-ai/removed-model` — so retirement is safe on the selection side today.

Allowlist handling on retirement: drop the **submit** id immediately, keep the **poll** paths for a
grace period so in-flight generations can still finish.

### F4. Every surface that pins a model id

| Surface | Storage | Behaviour on version change |
|---|---|---|
| `render_versions.model_used` | Postgres (`0001_init`) | Correct to keep the old id forever. **Labels break without F2.** |
| `SavedStyle.modelIds` | **localStorage** (`architect.savedStyles.v1`) | Worst case — lives in the user's browser indefinitely, never migrated. Silently falls back to the default model, so the style stops doing what its name says. |
| `ImageGenerator.modelIds` | React session state | Filtered per workflow by `validModelIds` |
| `suggestedModelId` ← `current.model_used` | derived in the project page | A retired id is silently ignored by `makeGenerator` |

Batches do not persist model ids — confirmed, nothing to migrate there.

**The localStorage styles surface needs the only real migration work.** On load, a style pinning a
`supersededBy` id is rewritten to the successor **and the user is told once**: *"This style ran
Seedream 4.5 — now runs Seedream 5."* Visible, not silent. A style pinning a retired id with no
successor keeps today's fallback behaviour, but says so.

### F5. The upgrade runbook *(this is the routine being asked for)*

1. New version spotted (F6)
2. Add a spec file: `status: "labs"`, `supersedes: <old id>` — one file, no other edits
3. `npm run eval -- --model <new id>` → scorecard against the incumbent's baseline
4. **Better?** flip new to `stable`; set old to `retired` + `supersededBy`; move `defaultFor` across
5. **Not better?** leave it in Labs, or drop the spec. The old model stays default. This is a real
   outcome, not a failure — newer is not automatically better
6. Saved styles migrate on next load with a one-time notice (F4)
7. Re-run the baseline so the next comparison is against the new incumbent

Steps 2–4 are the whole upgrade. That is the target: **one spec file, one command, one decision.**

### F6. Discovery — how we learn a new version exists

**Verified: `@fal-ai/client` bundles no model-listing API.** So discovery is not free, and the plan
must not assume an endpoint that may not exist.

- **Start here (recommended):** a monthly manual sweep against a written checklist of the families
  we run — Seedream, Nano Banana, Ideogram, flux-control/fill — plus 72h trigger-based checks when
  a major release is announced. Cheap, honest, and adequate at current scale.
- **Only if a machine-readable fal model index turns out to exist:** an `app/api/cron/model-watch`
  route that diffs it against the registry and logs an event, surfaced in cerion-hub alongside the
  existing controls. It fits the shape already there (`app/api/cron/train-loras`), but it is
  **gated on verifying that endpoint first** — do not build it on an assumption.

### F7. Silent drift — same id, different weights

Providers sometimes change a model behind a stable alias. F1–F6 all assume the id changes; this is
the case where it does not. Covered by **B3** (quarterly baseline re-run). Worth stating explicitly
because it is the failure mode with no external signal at all — the only way to notice is to keep
measuring.

## 6c. Part G — Market position *(web research, 2026-09-01)*

### G1. The market is past its tipping point

The RIBA AI Report 2026: **74% of UK practices now use AI in at least some projects, up from 59% in
2025**; 75% report a productivity improvement and 57% a positive ROI. Adoption is no longer the
question — tool choice is. That also means the window where "we use AI" is itself a differentiator
has closed.

### G2. What the market says these tools get wrong

Independent write-ups converge on two failures, and both matter to us:

1. **Geometry drift.** "Geometry shifts. Materials get invented. Proportions drift." Tools optimise
   for visual interest over design intent, producing "a confident, generic version of the building
   they designed." Named repeatedly as the reason AI renders are not client-ready.
2. **Workflow disconnection.** "Your model lives in one environment. The rendering tool lives
   somewhere else." Renders become stale snapshots; by the time a client comments, the feedback has
   drifted from the geometry that produced the image.

**Failure #1 is what our engine was built against** — geometry lock, canny/depth structural
conditioning, and the surgical mask with `paste_back` guaranteeing unmasked pixels are untouched.
That is not a marketing angle we need to invent; it is a claim we can make literally and defend
technically. It is also the claim we are currently *not* making.

**Failure #2 is where we are weakest and the incumbent is strongest** (G3).

### G3. Competitive landscape

| Tool | Price | Position |
|---|---|---|
| LookX | $20/mo | Ideation, X-point credits |
| ArkoAI | $29/mo | Sketch-first, SketchUp/Rhino/Revit, solo iteration |
| MyArchitectAI | $29/mo | Unlimited renders, 4K, commercial licence |
| ArchiVinci Team | ~$25/seat/mo | Team features, usage analytics |
| D5 Render | $38/mo Pro · $75/seat Teams | Real-time renderer with AI |
| Veras | premium | **Plugins for 7 BIM/CAD platforms** — Revit, SketchUp, Rhino, Vectorworks, Archicad, Forma, AllPlan |

Two conclusions:

- **The price anchor is $20–38/month per seat.** Our unit economics have to close under that, which
  is precisely why F0's 35% cost reduction is a strategic move rather than housekeeping.
- **Veras owns the workflow axis** through native CAD integration. We have `/api/headless/render`
  (the CAD bridge) already built, and the Strategic Business Overview correctly tells us not to
  claim it until it is real. **Turning that bridge into one actual plugin — SketchUp or Rhino — is
  the highest-leverage product bet available**, because it attacks failure #2 where every
  browser-only competitor is equally weak.

### G4. The flywheel is genuinely rare

Research finding: commercial AI rendering tools **do not** offer per-firm style training. The
documented route for a practice wanting its own visual language is rolling their own Stable
Diffusion — technical, self-hosted, out of reach for most firms.

`lib/flywheel/` already does this, org-scoped, at `MIN_TRAINING_IMAGES = 10`. **This is the most
defensible thing in the codebase and the market has no commercial equivalent.** It is also the
thing we are contractually honest-bound not to claim until the cohort proves lift (D3). That
sequencing is right: prove, then claim.

### G5. What this changes about the plan

- **A0 becomes urgent, not tidy** — the 4.5× undercharge is live (F0).
- **Model modernisation is a margin play**, not a features play. Frame it that way internally.
- **Positioning line, defensible today:** *others drift; we hold the geometry.* Failure #1 is the
  loudest complaint in the market and our engine is already the answer to it.
- **The biggest gap is a CAD plugin**, not a model. Worth its own brainstorm; explicitly out of
  scope for this document.
- **Do not compete on model breadth.** The market already reports "there is no best model, only the
  best model for this use case" — which is an argument for curation plus evidence, i.e. Parts A and B.

### G6. Sources

- [RIBA AI Report 2026](https://www.riba.org/work/insights-and-resources/ai-report/) · [RIBA: AI adoption reaches tipping point](https://www.riba.org/news/ai-adoption-reaches-tipping-point-across-uk-architecture/)
- [Motif — What most AI rendering tools get wrong about architecture](https://www.motif.io/blog/what-most-ai-rendering-tools-get-wrong-about-architecture)
- [Chaos — AI architectural rendering tools compared](https://blog.chaos.com/best-ai-rendering-tools-for-architects-compared) · [Maverickframe — 10 compared](https://maverickframe.com/blog/best-ai-rendering-tools/)
- [fal — Seedream 5.0 Pro edit](https://fal.ai/models/bytedance/seedream/v5/pro/edit) · [fal — Nano Banana 2](https://fal.ai/nano-banana-2) · [fal — Nano Banana 2 API reference](https://fal.ai/docs/model-api-reference/image-generation-api/nano-banana-2)
- [Atlas Cloud — Seedream 5.0 Pro price per image](https://www.atlascloud.ai/blog/ai-updates/seedream-5-0-pro-price) · [fal — image editing tools & prices](https://fal.ai/learn/tools/ai-image-editing-tools)
- [D5 Render pricing](https://visualizee.ai/blog/d5-render-pricing) · [Visioplan — 10 tools compared](https://visioplan.io/en/blog/ai-rendering-tools-architects-comparison-2026)
- [Spacely — is AI rendering accurate enough](https://www.spacely.ai/blog/is-ai-rendering-accurate-enough-for-architects)

## 6d. Part H — The flywheel captures nothing *(production check, 2026-09-03)*

### H1. What the data says

Phases 0–2 shipped and merged (PR #35). With production live, the flywheel was checked directly:

```
render_versions total       : 5     (all status "ready")
  status=approved           : 0
  qc_score >= 0.85          : 3
  qc>=0.85 AND not approved : 3
training_assets             : 0
firm_loras                  : 0
```

**No training asset has ever been captured, and no LoRA has ever trained.** Part D rests on this
mechanism and Part G4 identified it as the one thing no commercial competitor offers — so the
moat is currently not being filled, and its lift cannot be measured.

### H2. Why, in three layers

1. **Capture fires only on approval.** `captureTrainingAsset` has exactly one call site,
   `POST /api/versions/[id]/approve`. Rendering and prompting capture nothing.
2. **The high-QC branch is unreachable.** `shouldCaptureForTraining` returns true for
   `status === "approved"` **or** `qcScore >= 0.85`. The second clause clearly intends capture
   without explicit approval, but the only caller is the approve route, where the status is
   already "approved". The three renders scoring ≥0.85 are exactly what that clause was written
   to catch, and it never got the chance.
3. **Nothing would train yet anyway.** `MIN_TRAINING_IMAGES = 10`; there are 5 renders total.

### H3. The root cause is product, not plumbing

The approve button exists and works. **Zero of five renders were approved.** Reading the
studio's bottom bar explains why:

- `canRenderFinal` does **not** require `status === "approved"` — a user can go straight from
  render to 4K without ever approving
- "Approve draft" is a plain bordered button sitting next to "Enhance to 4K", which carries the
  `cerion-accent` fill and reads as the primary action
- The helper text says *"Happy with the preview? Approve it"* but never says what approving
  does for the user

So the natural path for a satisfied user — *I like this, make it big* — skips approval entirely.
Approval is optional, visually secondary, and unexplained. Zero uptake is the predictable result,
not a surprise.

### H4. Options

**A — Treat a 4K enhance as an approval signal (recommended).** Paying to finalise a render is
at least as strong an endorsement as clicking a button labelled "approve": the user spent money
to keep that specific image. Capture on enhance as well as on approve. Zero added friction, no
UI change, and the signal stays human rather than delegated to a judge. This alone would have
captured assets from the existing traffic.

**B — Say what approval is for.** One line at the point of approval: approving is what teaches
Cerion a practice's house style. Cheap, additive, and it makes the button worth pressing rather
than merely available.

**C — Resolve the dead `qcScore >= 0.85` branch deliberately.** Either delete it, or make it
live. **Recommendation: delete it.** Making it live would train a firm's style model on renders
nobody endorsed, selected by Gemini — the same judge Part B establishes we cannot yet validate
(§B4, and the `human.ts` gate added in Phase 2). Approval and payment are the only signals in
the system that mean *a person wanted this*; trading them for an LLM's opinion makes the moat
cheaper to fill and worth less once filled. Code that reads as if it works but cannot fire is
worse than no code — it hides the gap.

**Do NOT** widen capture to every render. Volume is not the constraint; endorsement is.

### H4b. Neither endorsement path is exercised *(checked while implementing H3)*

Implementing H3-A prompted a second look at production, and it is worse than H1 suggested:

```
render_versions with source="final" (a completed 4K enhance) : 0
render_versions with status="approved"                       : 0
```

**No 4K enhance has ever completed either.** So H3-A removes a real structural blocker, but it
will not by itself produce training data — nobody is reaching *either* terminal action. Five
renders exist in total, across two projects and four profiles.

The honest reading: the flywheel is not so much broken as untested. There is almost no usage to
capture. H3 makes capture work when endorsement happens; it does not make endorsement happen.

**This reorders the strategy.** Part D assumes a cohort producing approved renders, and Part G4
treats the flywheel as the moat. Both presuppose engagement that does not yet exist. Before
recruiting design partners, the question to answer is why the five renders that were generated
led to no approval, no 4K, and no second session — because a cohort of ten practices behaving the
same way produces ten times nothing.

Cheapest way to find out: watch one architect use it once. At this volume, analytics cannot tell
you what a single session will.

### H5. The cron is unobservable

`/api/cron/train-loras` is scheduled (`0 3 * * *`) and correctly 401s unauthenticated, but there
is no way to tell whether it runs: with zero training assets a successful tick and a silently
failing one look identical. `CRON_SECRET` must be set in Vercel or every invocation 401s. Add one
event per tick (`advanced`, `started`, `eligibleCohorts`) so the worker's health is visible before
it matters.

## 7. Sequencing

| Phase | Work | Depends on |
|---|---|---|
| ~~0~~ | A0 allowlist fix + tests | **shipped, live 2026-09-02** |
| ~~0~~ | A3.1 + A3.2 selection-state fixes | **shipped, live** |
| ~~1~~ | A1 registry refactor, A2 proxy hardening, A3.3 view-layer cleanup | **shipped, live** |
| ~~1.5~~ | F2 exact-id labels + F3 lifecycle states | **shipped, live** |
| **2** | B2 runner **shipped**; B1 real golden set + first baseline **blocked on source images + spend** | 1 |
| ~~H~~ | H3 A+B+C — capture on 4K enhance, explain approval, delete the dead clause | **PR #37** |
| **H5** | One event per cron tick — the worker is currently unobservable | — |
| **H6** | Find out why 5 renders produced 0 approvals and 0 4K enhances (H4b). Watch one architect use it. **Gates Part D** | — |
| **2.5** | F4 saved-style migration + F5 runbook written down | 1.5, 2 |
| **2.6** | First real bump: eval Nano Banana 2 + Seedream 5 Lite/Pro, adopt what wins (F0 margin case) | 2, 2.5 |
| **3** | C Labs shelf on existing `feature_flags` | 1, 2 |
| **4** | E histogram/false-colour quick win | — (parallel) |
| **5** | D cohort recruitment + instrumentation | parallel from Phase 1 |

**H6 is now the highest-value remaining work.** H3 (PR #37) removed the structural blockers, but
production shows neither endorsement path is reached at all — so the constraint is usage, not
plumbing. Part D cannot start until that is understood: a cohort of ten practices behaving like
the current five produces ten times nothing.
Phase 2 is blocked on source images and spend approval, so H should go first regardless.
4 runs alongside anything. **F6 discovery starts immediately** — the manual model sweep needs
no code and should not wait for any phase.

## 8. Cadence — the ritual that keeps us current

- **Monthly** — sweep fal's catalog for new image/edit models; eval any candidate; publish the
  scorecard internally.
- **Quarterly** — re-run baseline across all `stable` models to catch provider drift.
- **Trigger-based** — when a major model drops (a new Seedream, a new Nano), eval within 72h.
  With the registry plus harness this is roughly: write one spec file, run one command, read one
  scorecard.

## 9. Risks

| Risk | Mitigation |
|---|---|
| Registry refactor silently changes request params | Behaviour-preserving migration; existing engine tests must pass **unmodified** |
| Eval cost creep | Operator-only, admin tier, ~$4/model, never app-reachable |
| Gemini QC is itself a drifting judge | Pin the QC model version; keep human ratings on a golden subset as an anchor |
| Labs shelf becomes a dumping ground | Hard cap ~3 models, 90-day expiry, promotion rule enforced |
| Cohort produces no LoRA lift | That is a real finding — it retires the moat claim honestly rather than shipping it as marketing |

## 10. Open questions

- Promotion thresholds (QC margin, pick count) — set after the first baseline, not before.
- Should `labs` be `paid`-tier only, or flag-gated per user?
- Where do golden-set source images live — repo (`tests/golden/`) or a private bucket? Repo is
  simpler; a bucket avoids committing client-derived imagery. **Licensing of any real practice
  drawings used must be settled before they are committed anywhere.**
