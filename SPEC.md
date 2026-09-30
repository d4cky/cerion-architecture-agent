# Cerion — Architecture Spec

*Free-tier, client-orchestrated architectural visualization. This document describes the system as
shipped, not a build plan — for the original phase-gated build sequence see git history and
[AGENT_PLAYBOOK.md](AGENT_PLAYBOOK.md).*

> **Constraints (locked):** Vercel **Hobby (free)** + Supabase **free** · pay **only** for fal model
> calls · latency-optimized, progressive UX · stateless, scalable, reproducible · **no LangChain, no
> queue in the hot path, no long routes.**
>
> **Scale-up is a switch, not a rewrite.** Every free-tier limit has a documented one-line upgrade
> (§13). Build for free; flip switches when revenue arrives.

---

## 0. Naming & scope

| Name | What it refers to |
|---|---|
| **`architect-loop`** | The repository, the npm package, the engine, and the Vercel deployment (`architect-loop.vercel.app`). The infrastructure identity — the orchestration loop and its rules. |
| **Cerion** | The product brand the user sees: app title, logo, `cerion-accent` design tokens, and the `cerionstyle` LoRA trigger word. |

This split is intentional. `architect-loop` is *what the system is*; Cerion is *what it's called*.
Treat any code that says one when it means the other as a bug, not a synonym.

---

## 1. The core idea (why this shape)

The browser runs `orchestrate()` and talks to fal **through a thin server proxy** that injects the
key and guards spend. Each fal call (submit → poll → fetch result) is short, so **nothing times out
on Hobby (~10s cap)**. The server stays stateless and tiny; fal does all heavy compute; you pay only
for models.

```mermaid
flowchart LR
    B["Browser — orchestrate() runs here"] -->|short calls| P["/api/fal/* proxy<br/>(auth · rate-limit · allowlist · spend cap · key inject)"]
    P --> FAL[fal.ai — parallel models + Gemini QC]
    B -->|signed upload| ST[(Supabase Storage)]
    B -->|thin writes| R["/api/* sub-second routes"]
    R --> DB[(Supabase Postgres + Auth)]
```

**Wins:** free ✓ · latency ≈ one model (progressive reveal) ✓ · one portable engine ✓ · stateless =
scales free ✓.

### The three hard rules

These are invariants. Breaking one breaks the safety or the economics of the whole shape.

1. **Secrets are server-only.** `FAL_KEY` and `SUPABASE_SERVICE_ROLE_KEY` never reach a client
   bundle. `FAL_KEY` lives in exactly one place — the fal proxy — and **every** proxy call is
   guarded (auth → rate-limit → model allowlist → resolution cap → daily spend cap). Client
   orchestration means any logged-in user can trigger spend; these guards are what keep "pay only
   for models" from becoming "pay for abuse." Models are added/swapped in `lib/engine/adapters.ts`
   only.
2. **Never persist a raw fal URL.** fal outputs are ephemeral. The client downloads the winning
   image into the private `renders` bucket, then records the storage path. Reads go through signed
   URLs.
3. **RLS on every table; ownership re-checked in every mutating route.** The DB is the security
   boundary. The loop runs at `draft` resolution; `final` (4K) only ever happens on an explicit
   enhance/approve — cheap to iterate, costly only on commit.

---

## 2. Stack & dependencies

| Concern | Choice | Package |
|---|---|---|
| Framework | Next.js 15 (App Router) | `next` |
| Language | TypeScript (strict) | `typescript` |
| UI / data | React 19 + Tailwind + TanStack Query | `react`, `tailwindcss`, `@tanstack/react-query` |
| DB / Auth / Storage | Supabase | `@supabase/supabase-js`, `@supabase/ssr` |
| Models | fal.ai (client points at proxy) | `@fal-ai/client` |
| LLM (QC + compile/enhance) | Gemini | `@google/genai`, `@google/generative-ai` |
| Validation | Zod | `zod` |
| Rate limit | in-memory + DB fallback | *(no Redis on free tier)* |
| Test | Vitest + Playwright | `vitest`, `@playwright/test` |

> Secrets server-only. No `any` except isolated in fal adapters (`// VERIFY:` the shape). No route
> performs more than a sub-second of work in the hot path.

---

## 3. Repository structure (as shipped)

```
app/
├── (auth)/login/                       # magic-link sign-in
├── (app)/                              # auth-guarded shell
│   ├── dashboard/ · insights/ · account/
│   └── projects/[projectId]/page.tsx   # the studio: canvas, loop, timeline, 4K enhance polling
├── share/                              # public read-only share view
└── api/
    ├── fal/[[...path]]/                 # THE proxy (auth+limit+allowlist+res-cap+spend-cap+key inject)
    ├── qc/                             # Gemini vision grader (server-only key)
    ├── prompt/{enhance,compile}/       # Gemini prompt enhance + parametric compiler
    ├── uploads/sign/ · projects/ · versions/
    │   └── versions/[id]/{approve,enhance,enhance/result,comments,title}/
    ├── headless/render/                # CAD bridge — token-authed render
    ├── tokens/                         # mint/list/revoke API tokens (hashed)
    ├── cron/train-loras/               # flywheel LoRA training worker
    ├── ping/                           # keep-alive cron
    ├── share/ · shares/ · collaborations/ · comments/
    └── insights/ · usage/ · spend/ · limits/ · batches/
lib/
├── engine/                            # RUNS IN BROWSER
│   ├── adapters.ts                    # all fal models + upscale; add/swap models here ONLY
│   ├── orchestrator.ts                # orchestrate() — progressive callbacks, mode→model selection
│   ├── qc.ts                          # gradeOutput() — mode-weighted Gemini scoring
│   ├── composeInstruction.ts          # per-mode geometry directive (fal-free, UI-previewable)
│   └── imageSize.ts · types.ts
├── studio/modeConfig.ts               # the four workflow modes (architect-facing framing)
├── prompt/{compiler,enhance,knowledgeBase}.ts   # parametric compiler + free-text enhance
├── flywheel/{capture,cohorts,training,zip}.ts   # data flywheel → per-firm LoRAs
├── editor/{mask,curve,recipe,render,uploadMask}.ts  # non-destructive editor + surgical mask
├── headless/auth.ts                   # API-token mint/verify (hashed)
├── supabase/{server,client,service}.ts · falClient.ts (proxyUrl)
├── storage.ts · thumbnail.ts · ratelimit.ts · spend.ts · events.ts · validation.ts
├── board/ · comments/ · presence/ · share/ · projects/ · versions/ · insights/ · usage/ · batches/
components/canvas/{RenderViewport,FeedbackComposer,VersionTimeline,CandidateGrid,GenerationStudioPanel}.tsx
components/{editor,batch,account,projects,studio,usage}/
hooks/useGenerateLoop.ts              # drives orchestrate() + optimistic UI
supabase/migrations/0001…0027.sql     # 27 migrations (§8)
scripts/engine-smoke.ts
```

---

## 4. Environment (`.env.example`)

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL= / NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=            # server-only

# fal.ai
FAL_KEY=                              # server-only; ONLY inside the proxy

# Gemini — QC grader + prompt compile/enhance (server-only)
GEMINI_API_KEY=                       # AI Studio; or GEMINI_USE_ENTERPRISE + Vertex vars

# App
NEXT_PUBLIC_APP_URL=http://localhost:3000   # must be a Supabase Auth redirect origin (DEPLOY.md)
RENDERS_BUCKET=renders

# Free-tier abuse guards (proxy)
RATE_LIMIT_PER_MIN=10                 # per-user fal calls; 0 disables
MAX_RESOLUTION=draft                  # 'draft' (1K, free) | 'final' (4K)
DAILY_SPEND_CAP_USD=2                 # hard per-user/UTC-day cap; proxy 402s over it

# Client
NEXT_PUBLIC_MODEL_TIMEOUT_MS=90000    # cancel a stalled model's fal request

# Flywheel cron
CRON_SECRET=                          # Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`
```

API tokens for the CAD bridge are minted in-app and stored hashed — no env needed.

---

## 5. The fal proxy — `app/api/fal/[[...path]]/route.ts`

> **Superseded (Sept 2026).** The pass-through proxy was replaced by the engine gateway
> (`/api/engine/jobs`): neutral model keys, sealed job tokens, outputs copied to our CDN, the
> provider server-only behind `lib/engine/providers/`. See
> [docs/ENGINE_AND_VENDORS.md](docs/ENGINE_AND_VENDORS.md). The guards below still apply, in the
> gateway. The rest of this section is kept for history.

The **only** place `FAL_KEY` exists. Forwards short fal calls from the browser and guards every one:

```
Per request:
1. require auth (Supabase session)            -> 401 if none
2. per-user rate limit (lib/ratelimit)        -> 429 over RATE_LIMIT_PER_MIN
3. ALLOWLIST: only known fal model paths + QC  -> 403 otherwise   (lib/fal/proxyAllowlist.ts)
4. enforce MAX_RESOLUTION on the body          -> reject oversized image_size on free tier
5. daily spend cap (DAILY_SPEND_CAP_USD)       -> 402 if today's spend would exceed
6. inject `Authorization: Key ${FAL_KEY}`, forward to fal (run or queue endpoints)
7. return fal response verbatim
```

`lib/falClient.ts` configures `fal.config({ proxyUrl: '/api/fal' })`, so the browser SDK never sees
the key.

---

## 6. The engine (`lib/engine/`) — runs in the browser

`orchestrate(input, callbacks, deps)` fans out across the selected models in parallel and grades each
independently, with callbacks so the UI paints as results land instead of waiting for the batch:

```ts
interface OrchestrateCallbacks {
  onCandidate?:     (r: ModelResult) => void;    // paint the image the instant a model returns
  onGraded?:        (r: GradedResult) => void;    // badge it once Gemini QC scores (non-blocking)
  onModelProgress?: (id, status, queuePos) => void;
}
```

- **QC is a ranker, not a gate.** Default `MAX_RETRIES=0`: one fan-out pass, land the `✓` on the
  best candidate. We never silently regenerate. Generation failure is fatal for that model; a QC
  failure is soft — a successfully generated image is kept as an unscored draft, never thrown away.
- **Model selection by mode** (`selectAdapters`): a painted mask routes straight to `flux-lora-fill`
  (surgical inpaint). An explicit `models` list overrides mode. Otherwise models are ranked per
  mode (Ideogram for text-to-image; Seedream for lineart; Nano Banana Pro then Seedream for edits)
  and `quality` fans out across all, `latency` takes 2, `cost` takes the single cheapest. Structural
  control LoRAs are **opt-in only** — reachable via an explicit pick, never auto-selected.

### Models (`adapters.ts` — the only place to add/swap)

| Model | fal id | Role |
|---|---|---|
| Nano Banana Pro | `fal-ai/nano-banana-pro(/edit)` | Primary edit + text-to-image; 1K draft / 4K final |
| Seedream 4.5 | `fal-ai/bytedance/seedream/v4.5/edit` | Strong edit + lineart render |
| Ideogram v2 | `fal-ai/ideogram/v2` | Text-to-image concepts |
| flux-control-lora-canny | `fal-ai/flux-control-lora-canny` | **Spatial engine** — pins line drawings (strength 0.85) |
| flux-control-lora-depth | `fal-ai/flux-control-lora-depth` | **Spatial engine** — pins massing/photos (0.7) |
| flux-lora-fill | `fal-ai/flux-lora-fill` | **Surgical inpaint** — masked fill, `paste_back` keeps outside-mask pixels identical |
| clarity-upscaler | `fal-ai/clarity-upscaler` | **Enhance to 4K** — upscale an existing render (queue submit/poll), ~$0.12 |
| flux-lora-general-training | `fal-ai/flux-lora-general-training` | **Flywheel** — train per-firm style LoRA |

### The four workflow modes (`lib/studio/modeConfig.ts`)

Architects think in workflows, not ML input types. Each mode maps to a stored `input_kind`, a
geometry directive, a model ranking, and **mode-specific QC weights** — they are different pipelines.

| Mode (`kind`) | Needs image | Geometry lock | Directive (`composeInstruction`) |
|---|---|---|---|
| Refine a render (`photoreal_edit`) | yes | yes | lock/free preamble — preserve building, change only the request |
| Render a sketch (`lineart_render`) | yes | yes | lineart→photoreal, preserve geometry exactly |
| Render a massing model (`massing_render`) | yes | yes | massing→photoreal, preserve volumes + camera, add materials/lighting |
| Concept from a brief (`text_to_image`) | no | n/a | pass-through (nothing to preserve) |

### QC scoring (`qc.ts`)

Gemini vision grades five dimensions — `adherence`, `consistency`, `realism`, `artifact_free`,
`format` — combined with **per-mode weights** (`MODE_WEIGHTS`). Edits weight consistency (does it
stay the same building?); lineart weights realism; text-to-image zeroes consistency. Two vetoes cap
the score at 0.5: consistency < 0.4 on an edit (wrong building) or adherence < 0.3 (didn't attempt
the change). Pass threshold 0.75. Images are downscaled to ≤768px client-side before scoring to cut
Gemini vision tokens.

---

## 7. Prompt intelligence (`lib/prompt/`)

- **`enhance.ts`** rewrites an instruction into a single dense prose prompt (Gemini, with a
  deterministic KB-driven fallback for the free tier).
- **`compiler.ts`** — the **parametric compiler** — turns informal input into a deterministic
  *structured* spec via Gemini structured output: `structuralCore`, `materialPalette[]`,
  `lightingEnvironment`, `contextFoliage`, `cameraComposition`, and one dense `optimizedFluxPrompt`.
  Structured blocks keep materials/lighting consistent across the timeline and become editable
  "brief chips." When geometry is locked, `structuralCore` restates existing geometry as a
  preservation directive rather than inventing structure. `fallbackCompile` runs LLM-free when
  Gemini is unavailable, so the studio always renders.

Both modules are pure (no fal/network imports) so the routes supply Gemini I/O and the logic stays
unit-testable.

---

## 8. Data model — 27 migrations

Core types: `input_type` enum `('photoreal_edit','lineart_render','massing_render','text_to_image')`;
`version_status ('generating','ready','approved','failed')`; `resolution ('draft','final')`.
Core tables: `profiles`, `projects`, `render_versions` (parent_id tree), `events`. **RLS on every
table; ownership re-checked in mutating routes.**

| # | Migration | Adds |
|---|---|---|
| 0001 | init | profiles, projects, render_versions (version tree), events |
| 0002 | rls | row-level security on all core tables |
| 0003 | board | group versions from one "Generate all" run + tag source |
| 0004 | aspect_ratio | persist chosen aspect/size preset per version |
| 0005 | compare_candidates | keep losing candidates for side-by-side compare |
| 0006 | version_title | AI short title, populated lazily |
| 0007 | source_final | allow `final` (4K re-render of a draft) in the source constraint |
| 0008 | text_to_image | rename `text_in_image` → `text_to_image` |
| 0009 | project_trash | soft-delete projects to trash |
| 0010 | share_links | tokenised, revocable public read-only views |
| 0011 | share_options | label, expiry, toggles on a share link |
| 0012 | profile_plan | subscription tier (display only; billing not wired) |
| 0013 | edit_recipe | non-destructive editor recipe (adjustments, curves, HSL) |
| 0014 | rate_limits | cross-instance DB rate-limit fallback |
| 0015 | project_members | team collaboration — editor/viewer roles + member RLS |
| 0016 | render_comments | Figma-style contextual comments pinned to a render |
| 0017 | version_author | attribution — who created each version |
| 0018 | spend_limit | user-configurable daily spend cap |
| 0019 | profile_avatar | avatar storage path |
| 0020 | training_flywheel | `training_assets` corpus + `firm_loras` (the moat) |
| 0021 | api_tokens | scoped, revocable, hashed API tokens for the CAD bridge |
| 0022 | massing_render | add `massing_render` to the `input_type` enum |
| 0023 | profile_tier | `user_tier` enum (`trial`/`paid`/`admin`) driving the daily spend-cap selector |
| 0024 | waitlist | invite-only gate — `profiles.approved`, operator auto-promotion trigger |
| 0025 | site_controls | operator-console tables: `site_settings` (maintenance/signups/banner), `feature_flags` |
| 0026 | profiles_privilege_guard | BEFORE trigger blocks self-escalation of `tier`/`approved` via the anon/authenticated roles |
| 0027 | spend_ledger | service-role-only `spend_ledger` table — the cap's sole source of truth, closing the client-writable-table bypass |

### Version state machine

```mermaid
stateDiagram-v2
    [*] --> ready: v0 (POST /projects)
    ready --> generating: Generate (optimistic node)
    generating --> ready: winner persisted (POST /versions)
    generating --> failed: all models failed
    ready --> approved: approve  →  flywheel capture
    approved --> generating: revise (new child)
    ready --> generating: revise (new child) / surgical inpaint
    ready --> ready: enhance to 4K (Clarity upscale of the same pixels)
```

`passedThreshold=false` (QC couldn't score) → still `ready`, flagged in UI ("couldn't fully match —
refine?"), never silently retried.

---

## 9. Storage & thin routes

- Bucket **`renders`**, private. Path `{user_id}/{project_id}/{version_id}.png`. Reads via signed
  URLs. Grids serve **thumbnails**; full-res is fetched only for the active viewport (egress
  optimization — `lib/thumbnail.ts`).
- `POST /api/uploads/sign` → `{ path, signedUrl }`; the client PUTs the file directly.
- `POST /api/projects` → insert project + **v0** (`status='ready'`, image = source).
- `GET /api/projects/[id]` → project + version tree (signed URLs attached).
- `POST /api/versions` → record a finished `render_versions` row (the browser already did the model
  calls; this just records truth) + `logEvent`.
- `POST /api/versions/[id]/approve` → `status='approved'` + **flywheel capture** (§10).
- `POST /api/versions/[id]/enhance` → submit the **existing** render to the Clarity upscaler queue,
  return a `requestId` (202). `…/enhance/result` polls and, once COMPLETE, persists the 4K image.
  This upscales the approved pixels — it does **not** regenerate.

---

## 10. Data flywheel — per-firm style LoRAs (`lib/flywheel/`)

The moat: the accumulated **(input geometry, finalized prompt, winning render)** matrix, unique to
each firm's taste.

- **Capture** (`capture.ts`): on approval / high QC, upsert a `training_assets` triple. Idempotent
  (unique on `version_id`), best-effort — a flywheel write must never fail an approval.
- **Cohorts** (`cohorts.ts`): `selectTrainableCohorts` groups a firm/user's winners once there are
  enough examples.
- **Training** (`training.ts`): a daily cron (`/api/cron/train-loras`, `Authorization: Bearer
  CRON_SECRET`, service-role, ≤2 jobs/run) assembles the cohort's renders into a ZIP, uploads to fal
  storage, submits `flux-lora-general-training`, polls, and stores the `diffusers_lora_file` URL on a
  `firm_loras` row scoped to org/user. Trigger word: `cerionstyle`.

> **This is an explicit, still-unvalidated bet.** It assumes architects generate enough approved
> renders to train on *and* value a learned house style enough to stay. Validate with real
> architects before building more platform; don't expand until three say "I'd pay."

---

## 11. CAD bridge — `app/api/headless/render`

Token-authenticated render for native CAD plugins (SketchUp, Rhino). Auth is a hashed API token
(minted via `/api/tokens`, plaintext shown once), not a session. It reuses the **same** engine,
spend cap, and rate limiter as the web app; `FAL_KEY` stays server-side. Node runtime, `maxDuration`
120s (a server-side draft + QC can run tens of seconds).

---

## 12. Collaboration & sharing

- **Members** (`project_members`, 0015): invite editors/viewers; `can_edit_project()` SECURITY
  DEFINER helper drives member RLS without recursion. Versions, comments, and the training corpus all
  honour membership.
- **Comments** (`render_comments`, 0016): Figma-style, pinned to a spot on a specific render version.
- **Presence**: live collaborator colors (`lib/presence/userColor.ts`).
- **Share links** (0010/0011): tokenised, revocable, optionally labelled/expiring public read-only
  views, served under `/share`.

---

## 13. Free-tier realities

| Limit | Impact | Mitigation now |
|---|---|---|
| Hobby ~10s function cap | long gen route impossible | ✅ client orchestration — each proxy call is short |
| No managed Redis | rate-limit store | in-memory per instance + `rate_limits` DB fallback |
| Supabase pauses ~7d idle | slow first hit | daily `/api/ping` cron |
| Vercel Hobby cron | once/day cap | flywheel training runs daily (`0 3 * * *`) |
| Storage ~1GB | ~500–1000 renders | thumbnails in grids; keep finals + current drafts; prune old drafts |
| Client can trigger spend | cost abuse | **proxy guards mandatory** (auth+limit+allowlist+res cap+spend cap) |

---

## 14. Scale-up switches (flip when revenue arrives — no rewrite)

| Trigger | Switch | File |
|---|---|---|
| Loops feel slow under load | Vercel Pro + move `orchestrate` server-side, or keep client + add fal queue/webhook | `app/api/fal/*` |
| Abuse / scale | swap in-memory limiter → Upstash Redis | `lib/ratelimit.ts` (one adapter) |
| Need higher fidelity by default | `MAX_RESOLUTION=final` | env only |
| Teams / firms billing | activate `org_id` billing on existing member + RLS scaffolding | migrations |
| Storage full | move bucket → S3/R2 + CDN | `lib/storage.ts` (one adapter) |
| New/better model | add adapter | `lib/engine/adapters.ts` only |
| Faster LoRA cadence | move training cron off Hobby's once-daily cap | `vercel.json` |

> Everything costly is behind an **adapter or an env flag**. Scaling = changing config, not
> architecture.

---

## 15. Guardrails

- ❌ No LangChain · ❌ no long routes · ❌ no `FAL_KEY`/service-role outside the server · ❌ never
  persist a fal URL.
- ✅ Every proxy call: auth + rate-limit + model allowlist + resolution cap + daily spend cap.
- ✅ RLS on all tables; ownership re-checked in mutations.
- ✅ Loop at `draft`; `final` (4K) only on explicit enhance/approve. QC is a ranker — no silent
  regeneration.
- ✅ Models swap in `adapters.ts` only; the orchestrator never changes. Prompt/QC logic stays pure
  and unit-tested.
</content>
