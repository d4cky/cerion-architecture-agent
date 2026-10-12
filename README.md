# Cerion

**Client-orchestrated, free-tier architectural visualization.** Bring a render, a sketch, a massing
model, or just a brief; revise it in a tight loop until it's right; keep every version. The browser
runs the whole generation loop and starts each model call through Cerion's own **engine gateway**
(`/api/engine/jobs`) — short calls, so nothing times out on Vercel Hobby, you pay **only** for model
calls, and the browser never learns which provider runs a model.

> **Naming — intentional, not drift.**
> **`architect-loop`** is the *repository, engine, and deployment* (npm package `architect-loop`,
> hosted at `architect-loop.vercel.app`). It's the infrastructure name: the orchestration loop and
> the rules that keep it cheap and safe.
> **Cerion** is the *product brand* the user sees — the app title, the logo, the `cerion-accent`
> design tokens, and the `cerionstyle` trigger word baked into every per-firm style LoRA.
> One system, two names: `architect-loop` is what it *is*, Cerion is what it's *called*.

---

## The three hard rules (do not break)

Everything else can change; these cannot. They're what make "free + client-orchestrated" safe.

1. **Secrets and providers are server-only.** Provider keys and `SUPABASE_SERVICE_ROLE_KEY` never
   reach a client bundle, and neither does the provider itself: models are neutral keys
   (`nano-banana-pro`, `structural-lines`…) and the only module that knows where a model runs is
   `lib/engine/providers/`. Because the browser can trigger spend, **every** job is guarded: auth →
   verified email → rate limit → known model → approval → resolution cap → spend reservation. Add
   a model in `lib/engine/models/registry.ts` + `lib/engine/providers/catalog.ts`; a test fails if
   they disagree, and another fails if any browser-reachable module imports the provider layer.
2. **Never persist or show a provider URL.** Provider outputs are ephemeral. The gateway copies
   each finished render to our own storage before answering, so the browser only ever sees our
   CDN; a kept render is then copied to its version's permanent key.
3. **RLS on every table; ownership re-checked in every mutating route.** The database is the
   security boundary, not the UI. Loop runs at `draft`; `final` resolution only ever happens on an
   explicit enhance/approve — cheap to iterate, costly only on commit.

## The bet: client orchestration

The browser runs `orchestrate()` and starts each model call on the **engine gateway**, which checks
and reserves spend, queues the job with whichever provider the catalog names, and hands back a
sealed job token (AES-256-GCM: opaque, tamper-proof, bound to the user). The browser polls the
token; when the render lands the gateway copies it to our CDN and returns that URL. Each call is
short, so **no route ever approaches the Hobby ~10s cap**. See
[docs/ENGINE_AND_VENDORS.md](docs/ENGINE_AND_VENDORS.md).

```
Browser — orchestrate() runs here ──{model key}──▶ POST /api/engine/jobs ──▶ provider (server-only)
   │           ◀──── sealed job token ───────────  (auth · limits · reserve)
   │──poll token──▶ GET /api/engine/jobs/:job ──▶ done? copy output → our CDN ──▶ { imageUrl }
   ├──signed upload──▶ R2 (CDN)
   └──thin writes──▶ /api/* sub-second routes ──▶ Supabase Postgres + Auth
```

**Wins:** free ✓ · perceived latency ≈ one model (progressive reveal) ✓ · one portable engine ✓ ·
stateless = scales by flipping switches, not rewriting (see [SPEC.md](SPEC.md) §13).

---

## What's shipped

### Four workflow modes
Architects think in workflows, not ML input types. The studio speaks in four modes
([`lib/studio/modeConfig.ts`](lib/studio/modeConfig.ts)); each one routes to different models,
prepends a different geometry directive ([`composeInstruction`](lib/engine/composeInstruction.ts)),
and is graded with **mode-specific QC weights** ([`lib/engine/qc.ts`](lib/engine/qc.ts)) — they are
genuinely different pipelines, not one prompt with four labels.

| Mode | Input | What it does | QC emphasis |
|---|---|---|---|
| **Refine a render** | existing render/photo | Edit materials, lighting, details — building stays put | consistency veto on; adherence-weighted |
| **Render a sketch** | line drawing | Lineart → photoreal; every line preserved | realism up, consistency down |
| **Render a massing model** | SketchUp/Rhino viewport, untextured massing | Volumes + camera locked; materials & lighting generated | consistency + realism balanced |
| **Concept from a brief** | text only | Fresh concept, no image | adherence + realism; no consistency |

### Spatial engine — structure that can't warp
Optional structural conditioning so a revision can't drift the walls. `flux-control-lora-canny`
pins line drawings (strength 0.85 — lines are authoritative); `flux-control-lora-depth` pins massing
models and photos (0.7 — freedom to interpret materials without moving the planes). Opt-in: reached
by an explicit model pick, never blanket-applied.

### Surgical inpaint — localized, non-destructive edits
Paint a mask in the editor and the loop routes straight to `flux-lora-fill` masked inpainting.
`paste_back` keeps everything outside the mask **pixel-identical**, so "change just this window"
can't disturb the rest of the composition. The non-destructive editor
([`lib/editor/`](lib/editor/)) also does curves, HSL, exposure/temperature and a full adjustment
recipe before any pixels leave the browser.

### Parametric prompt compiler
Beyond free-text enhance, [`lib/prompt/compiler.ts`](lib/prompt/compiler.ts) turns informal input
into a **deterministic structured spec** via Gemini structured output: `structuralCore`,
`materialPalette[]`, `lightingEnvironment`, `contextFoliage`, `cameraComposition`, plus one dense
`optimizedFluxPrompt`. Structured blocks keep materials and lighting consistent across every version
in the timeline and surface as editable "brief chips." Deterministic fallback compile runs when
Gemini is rate-limited (free tier), so the studio always has something to render.

### Data flywheel — per-firm style LoRAs (the moat)
Every approved / high-QC render is captured (idempotently, best-effort — never fails an approval)
as a training triple: **input geometry → finalized prompt → winning render**
([`training_assets`](supabase/migrations/0020_training_flywheel.sql)). A daily cron
([`app/api/cron/train-loras/`](app/api/cron/train-loras/route.ts)) assembles a cohort's winners into
a dataset, trains a `flux-lora-general-training` job, and stores the result as a `firm_loras` row
scoped to the org (firm) or user — trigger word `cerionstyle`. Over time the system learns a
studio's house style. **This is the intended moat, and it's an explicit, still-unvalidated bet** (see
[Open bet](#open-bet) below).

### CAD bridge — headless render from native plugins
[`POST /api/headless/render`](app/api/headless/render/route.ts) is a token-authenticated entry point
(hashed API tokens via [`/api/tokens`](app/api/tokens/route.ts)) for SketchUp/Rhino plugins. It
reuses the exact same engine, spend cap, and rate limiter as the web app (via server-side adapters)
— provider keys never leave the server.

### Collaboration & sharing
Project members with roles ([`project_members`](supabase/migrations/0015_project_members.sql) + RLS
member policies), per-render comments, live presence colors, and public share links with options.

### "Enhance to 4K" — upscale, not regenerate
Enhancing a version submits the **existing winning render** to the upscaler
([enhance route](app/api/versions/[versionId]/enhance/route.ts), reserved against the daily budget
like any other render) and persists the 4K result. It upscales the pixels you
approved — it does **not** re-run generation. Submit-and-poll, so no function is held open for the
multi-minute upscale.

### Plus
Folder batch render, usage insights & spend limits, daily-cap + in-memory rate limiting, thumbnail
egress optimization (grids serve thumbs; full-res only for the active viewport), and 27 migrations
(see [SPEC.md §8](SPEC.md#8-data-model--22-migrations)).

---

## Stack

| Concern | Choice |
|---|---|
| Framework | Next.js 15 (App Router), React 19, TypeScript strict |
| UI / data | Tailwind, TanStack Query |
| DB / Auth / Storage | Supabase (Postgres + Auth + private Storage) |
| Models | Engine gateway + provider catalog — Nano Banana Pro, Seedream 4.5, Ideogram v2, Structural Lines/Depth, Surgical Fill, 4K Enhance, house-style training (currently hosted on fal.ai) |
| LLM (QC + compile/enhance) | Gemini (`@google/genai`) |
| Validation | Zod |
| Test | Vitest (unit) + Playwright (e2e) |

No LangChain, no queue in the hot path, no long routes — by rule.

## Setup

```bash
npm install
cp .env.example .env        # fill Supabase keys, FAL_KEY, Gemini key, CRON_SECRET
# In Supabase: run every file in supabase/migrations in order, then create a PRIVATE bucket "renders".
npm run dev                 # http://localhost:3000  → redirects to /login
```

## Verify

```bash
npm run test        # unit (engine, qc, compiler, flywheel, editor, modes)
npm run typecheck
npm run smoke -- "https://your/sample-render.png"   # full engine pass with the server adapters
npm run qa:e2e      # Playwright (needs a saved session: npm run qa:session)
```

`npm run qa:all` runs test + typecheck + lint + build + e2e.

---

## Open bet

The flywheel is the moat — and it's unvalidated. It assumes architects (a) generate enough approved
renders to train on, and (b) value a learned "house style" enough to stay. Validate it explicitly
with real architects before building more platform: *"If this learned your studio's style over time,
is that worth staying for?"* If they shrug, the flywheel is engineering you can pause; if they light
up, it's the whole pitch. **Product gate: don't build more platform until three architects say "I'd
pay."**

## More

- [SPEC.md](SPEC.md) — architecture, data model, engine internals, free-tier realities, scale-up switches.
- [STATUS.md](STATUS.md) — **start here**: what's live, what's pending, where everything is.
- [docs/AGENT_PLAYBOOK.md](docs/AGENT_PLAYBOOK.md) — how this repo is built (one phase = one branch = one PR).
- [DEPLOY.md](DEPLOY.md) — Vercel Hobby + Supabase free deployment.
- [tests/TEST_CASES.md](tests/TEST_CASES.md) — acceptance cases.
- [docs/](docs/) — accounts and usage, pricing, engine and vendors, legal, AI policy.

## Commit trailers

Commits must not contain `Co-Authored-By:` or `Claude-Session:` trailers (case-insensitive).
`npm install` runs the `prepare` script, which sets `git config core.hooksPath .githooks` so the
`commit-msg` hook (`scripts/check-trailers.mjs`) rejects such commits locally. The
`Commit trailers` workflow re-checks every commit in a pull request and fails if any match.
