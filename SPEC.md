# Infrastructure Build Spec v2 — Free-Tier, Client-Orchestrated
*Target executors: **Cursor** / **Claude Code**. Build phases 0→8 in order; pass each Acceptance before continuing.*

> **Constraints locked:** Vercel **Hobby (free)** + Supabase **free** · pay **only** for fal model calls · latency-optimized · progressive UX · stateless, scalable, reproducible · **no LangChain, no queue, no long routes.**
>
> **Scale-up is a switch, not a rewrite.** Every free-tier limit has a documented one-line upgrade (§13). Build for free; flip switches when revenue arrives.

---

## 0. Agent Execution Protocol

1. Phases **0→8 in order**; do not start a phase until the prior **Acceptance** passes.
2. TypeScript `strict: true`. No `any` except isolated in fal adapters (`// VERIFY:` the shape).
3. **Secrets server-only:** `FAL_KEY`, `SUPABASE_SERVICE_ROLE_KEY` never reach the client bundle.
4. **No route may exceed ~8s of work** (Hobby caps ~10s). The hot path runs in the browser; server routes are sub-second proxy/DB calls only.
5. RLS on every table. Ownership re-checked in every mutating route.
6. Uncertain fal slug/field → leave `// VERIFY:`, never guess silently.

---

## 1. The Core Idea (why this shape)

The browser runs `orchestrate()` and talks to fal **through a thin server proxy** that injects the key and guards spend. Each fal call (submit → poll → fetch result) is short, so **nothing times out on Hobby**. Server stays stateless and tiny; fal does all heavy compute; you pay only for models.

```mermaid
flowchart LR
    B["Browser — orchestrate() runs here"] -->|short calls| P["/api/fal/* proxy<br/>(auth · rate-limit · allowlist · key inject)"]
    P --> FAL[fal.ai — parallel models + QC]
    B -->|signed upload| ST[(Supabase Storage)]
    B -->|thin writes| R["/api/* sub-second routes"]
    R --> DB[(Supabase Postgres + Auth)]
```

**Wins:** free ✓ · latency ≈ one model (progressive reveal) ✓ · one portable engine ✓ · stateless = scales free ✓.

---

## 2. Stack & Dependencies

| Concern | Choice | Package |
|---|---|---|
| Framework | Next.js 15 (App Router) | `next` |
| Language | TS (strict) | `typescript` |
| UI / data | React + Tailwind + TanStack Query | `react`, `tailwindcss`, `@tanstack/react-query` |
| DB/Auth/Storage | Supabase | `@supabase/supabase-js`, `@supabase/ssr` |
| AI routing | fal.ai (client points at proxy) | `@fal-ai/client` |
| Validation | Zod | `zod` |
| Rate limit (free) | in-memory + DB fallback | *(no Redis on free tier)* |

```bash
npx create-next-app@latest . --typescript --tailwind --app --eslint --no-src-dir
npm i @supabase/supabase-js @supabase/ssr @fal-ai/client zod @tanstack/react-query
```
> `// VERIFY:` latest stable + commit lockfile (reproducibility).

---

## 3. Repository Structure

```
.
├── app/
│   ├── (auth)/login/page.tsx
│   ├── (app)/layout.tsx                    # auth guard
│   ├── (app)/dashboard/page.tsx
│   ├── (app)/projects/[projectId]/page.tsx # Canvas / Loop
│   ├── api/
│   │   ├── fal/[...path]/route.ts          # fal proxy (guards + key inject)
│   │   ├── uploads/sign/route.ts
│   │   ├── projects/route.ts               # POST create (+v0)
│   │   ├── projects/[projectId]/route.ts   # GET tree
│   │   ├── versions/route.ts               # POST record finished version (thin)
│   │   └── versions/[versionId]/approve/route.ts
│   └── layout.tsx
├── lib/
│   ├── engine/                             # RUNS IN BROWSER
│   │   ├── types.ts
│   │   ├── adapters.ts                     # nanoBananaPro, gptImage15, seedream45
│   │   ├── qc.ts                           # gradeOutput()
│   │   └── orchestrator.ts                 # orchestrate() — progressive callbacks
│   ├── supabase/{server,client,service}.ts
│   ├── falClient.ts                        # fal configured with proxyUrl
│   ├── ratelimit.ts                        # free-tier guard
│   ├── storage.ts                          # signed upload/download
│   ├── events.ts                           # logEvent()
│   └── validation.ts                       # zod schemas
├── components/canvas/{RenderViewport,FeedbackComposer,VersionTimeline,CandidateGrid}.tsx
├── hooks/useGenerateLoop.ts                # drives orchestrate() + optimistic UI
├── supabase/migrations/{0001_init,0002_rls}.sql
├── scripts/engine-smoke.ts
└── .env.example
```

---

## 4. Environment (`.env.example`)

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=          # server-only
FAL_KEY=                            # server-only — used ONLY inside the proxy
NEXT_PUBLIC_APP_URL=http://localhost:3000
RENDERS_BUCKET=renders
QC_THRESHOLD=0.75
MAX_RETRIES=1
RATE_LIMIT_PER_MIN=10               # per-user fal calls — abuse guard
MAX_RESOLUTION=draft                # free-tier cap; flip to 'final' when scaling
```

---

## 5. The fal Proxy — `app/api/fal/[...path]/route.ts`

The **only** place `FAL_KEY` exists. Forwards short fal REST calls from the browser and guards every one.

```ts
export const runtime = 'edge';   // fast, cheap, sub-second

// Per request:
// 1. require auth (Supabase session) -> 401 if none
// 2. rate-limit per user (lib/ratelimit) -> 429 if over RATE_LIMIT_PER_MIN
// 3. ALLOWLIST: only permit known fal model paths + the QC model -> 403 otherwise
// 4. enforce MAX_RESOLUTION on the forwarded body (reject larger image_size on free tier)
// 5. inject `Authorization: Key ${FAL_KEY}`, forward to https://fal.run/<path> (or queue endpoints)
// 6. stream/return fal response verbatim
```
> **Why this is non-negotiable:** client-side orchestration means any logged-in user can trigger fal spend. The allowlist + rate limit + resolution cap are what keep "pay only for models" from becoming "pay for abuse." `// VERIFY:` exact fal REST base + model paths.

`lib/falClient.ts`:
```ts
import { fal } from '@fal-ai/client';
fal.config({ proxyUrl: '/api/fal' });   // browser → never sees the key
export { fal };
```

---

## 6. Engine — progressive, non-blocking (`lib/engine/`)

Same logic as before, **runs in the browser**, with callbacks so the UI paints as results land instead of waiting for the full batch.

```ts
// orchestrator.ts
export interface OrchestrateCallbacks {
  onCandidate?: (r: ModelResult) => void;     // paint image the instant a model returns
  onGraded?:    (r: GradedResult) => void;     // badge it once QC scores (non-blocking)
}
export async function orchestrate(
  input: GenerationInput,
  cb: OrchestrateCallbacks = {},
): Promise<OrchestrationOutput>;
// flow:
//  - launch all selected models in parallel (Promise per model)
//  - as EACH resolves: cb.onCandidate(result)  ← first paint ≈ fastest model
//  - QC each independently as it lands: cb.onGraded(graded)  ← never blocks first paint
//  - resolve with best PASS (sorted); retry once with QC reasons if none pass
```
- `adapters.ts`: add/swap models here only.
- `qc.ts`: `gradeOutput(imageUrl, instruction)` via the proxy.
- Selection by mode unchanged: `quality` = all, `latency` = 2, `cost` = cheapest 1.

---

## 7. Latency + UX Spec (perceived latency ≈ one model)

`hooks/useGenerateLoop.ts` drives the loop:

1. **Optimistic:** on Generate, immediately insert a skeleton version node (no network wait).
2. **Parallel fan-out** via proxy → wall-clock ≈ *slowest single model*, not the sum.
3. **First paint:** `onCandidate` swaps skeleton → first image (~10–15s).
4. **Others** fill a `CandidateGrid` under a "see other options" expander.
5. **QC badge** ("✓ best match", score) lands via `onGraded` a beat later — user already sees an image.
6. **Approve:** client uploads chosen image to Storage (signed URL) → `POST /api/versions` records the row. Sub-second.

| UX rule | Implementation |
|---|---|
| Never block on QC to show an image | progressive `onCandidate` paint |
| Never block on network to register an action | optimistic nodes, reconcile on response |
| Cheap loop, costly only on commit | loop at `draft`; `final` only on approve |
| Snappy nav | TanStack Query cache of the version tree |

---

## 8. Data Model — `supabase/migrations/0001_init.sql`

```sql
create extension if not exists "pgcrypto";
create type input_type     as enum ('photoreal_edit','lineart_render','text_in_image');
create type version_status as enum ('generating','ready','approved','failed');
create type resolution     as enum ('draft','final');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  org_id uuid, email text, created_at timestamptz default now()
);
create table projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  org_id uuid, title text not null, input_kind input_type not null,
  source_image_url text not null, created_at timestamptz default now()
);
create table render_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  parent_id uuid references render_versions(id) on delete set null,
  feedback_text text, image_url text, model_used text,
  qc_score numeric(3,2), status version_status not null default 'generating',
  resolution resolution not null default 'draft', cost_usd numeric(8,4) default 0,
  created_at timestamptz default now()
);
create index on render_versions(project_id);
create index on render_versions(parent_id);
create table events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete set null,
  project_id uuid, version_id uuid, type text not null,
  payload jsonb default '{}'::jsonb, created_at timestamptz default now()
);
create index on events(project_id);
create index on events(type);
```

### RLS — `0002_rls.sql`
```sql
alter table profiles enable row level security;
alter table projects enable row level security;
alter table render_versions enable row level security;
alter table events enable row level security;
create policy own_profile  on profiles for all using (auth.uid()=id) with check (auth.uid()=id);
create policy own_projects on projects for all using (auth.uid()=user_id) with check (auth.uid()=user_id);
create policy own_versions on render_versions for all
  using (exists (select 1 from projects p where p.id=project_id and p.user_id=auth.uid()))
  with check (exists (select 1 from projects p where p.id=project_id and p.user_id=auth.uid()));
create policy own_events on events for all using (auth.uid()=user_id) with check (auth.uid()=user_id);
```

---

## 9. Storage & Thin Routes

- Bucket **`renders`**, private. Path `{user_id}/{project_id}/{version_id}.png`. Reads via signed URLs.
- `POST /api/uploads/sign` → `{ path, signedUrl }`; client PUTs directly (keeps big files off routes).
- `POST /api/projects` → insert project + **v0** (`status='ready'`, image=source).
- `GET /api/projects/[id]` → project + version tree (signed urls attached).
- `POST /api/versions` → body `{ projectId, parentVersionId?, instruction, model_used, qc_score, image_path, cost_usd, passedThreshold }` → insert finished `render_versions` row + `logEvent('generate_done', ...)`. **No model calls here** — the browser already did them; this just records truth.
- `POST /api/versions/[id]/approve` → `status='approved'`; optional client-driven `final` re-gen.

> **Storage flow note:** the *client* persists the winning fal image to `renders` via the signed URL, then calls `POST /api/versions` with the storage path. fal URLs are ephemeral — never store one.

---

## 10. Version State Machine

```mermaid
stateDiagram-v2
    [*] --> ready: v0 (POST /projects)
    ready --> generating: Generate (optimistic node)
    generating --> ready: winner persisted (POST /versions)
    generating --> failed: all models failed / no pass after retry
    failed --> generating: retry
    ready --> approved: approve
    approved --> generating: revise (new child)
    ready --> generating: revise (new child)
```
`passedThreshold=false` → still `ready`, flagged in UI ("couldn't fully match — refine?"), logged as `grade_fail`.

---

## 11. Build Sequence (acceptance-gated)

| Phase | Tasks | Acceptance |
|---|---|---|
| **0 · Scaffold** | create-next-app, deps, `.env.example`, React Query provider | `npm run dev` serves app |
| **1 · DB** | Supabase project; run both migrations; private `renders` bucket | tables + enums + RLS present |
| **2 · Auth** | supabase clients; magic-link login; `(app)/layout.tsx` guard; profiles upsert on login | unauthed→`/login`, authed→`/dashboard` |
| **3 · Proxy + Engine** | `/api/fal/[...path]` (auth+rate-limit+allowlist+res-cap+key inject); `lib/falClient`; engine files; `scripts/engine-smoke.ts` (browser-context or node-with-token) | smoke run returns winner+score+cost through the proxy; key never in client |
| **4 · Upload + Project** | `storage.ts`; sign route; `POST/GET projects` | upload → project + v0 via GET, RLS-scoped |
| **5 · Loop (client)** | `useGenerateLoop`, `orchestrate` callbacks, optimistic node, `CandidateGrid`, `POST /versions` | Generate → first image paints early, QC badge follows, version persisted |
| **6 · Approve** | approve route + optional final re-gen | approve sets status; final child appears |
| **7 · Frontend** | dashboard, canvas, timeline | full loop in browser: upload→feedback→progressive result→approve/revise→tree persists |
| **8 · Deploy** | Vercel Hobby + Supabase free; envs; region near users; daily keep-alive cron | loop works on deployed free URL |

---

## 12. Free-Tier Realities (plan for these now)

| Limit | Impact | Mitigation now |
|---|---|---|
| Hobby ~10s function cap | long gen route impossible | ✅ client orchestration — each proxy call is short |
| No managed Redis | rate-limit store | in-memory per instance + `events`-table fallback count |
| Supabase pauses ~7d idle | slow first hit | daily cron ping (Hobby cron allowed) |
| Storage ~1GB | ~500–1000 renders | keep finals + current drafts; prune old draft images |
| Client can trigger spend | cost abuse | **proxy guards are mandatory** (auth+limit+allowlist+res cap) |

---

## 13. Scale-Up Switches (flip when revenue arrives — no rewrite)

| Trigger | Switch | File |
|---|---|---|
| Loops feel slow under load | Vercel Pro + move `orchestrate` server-side OR keep client + add fal queue+webhook | `app/api/fal/*`, optional `app/api/webhooks/fal` |
| Abuse / scale | swap in-memory limiter → Upstash Redis | `lib/ratelimit.ts` (one adapter swap) |
| Need higher fidelity | `MAX_RESOLUTION=final` | env only |
| Teams / clients | activate `org_id` + add org RLS policies + billing | migrations + RLS |
| Storage full | move bucket → S3/R2 + CDN | `lib/storage.ts` (one adapter swap) |
| New/better model | add adapter | `lib/engine/adapters.ts` only |

> Everything costly is behind an **adapter or an env flag**. Scaling = changing config, not architecture.

---

## 14. Guardrails

- ❌ No LangChain · ❌ no long routes · ❌ no `FAL_KEY` outside the proxy · ❌ never persist a fal URL.
- ✅ Every proxy call: auth + rate-limit + model allowlist + resolution cap.
- ✅ RLS on all tables; ownership re-checked in mutations.
- ✅ Loop at `draft`; `final` only on approve. Retries capped at `MAX_RETRIES`.
- ✅ Models swap in `adapters.ts` only; the orchestrator never changes.

---
*Build 0→8, acceptance-gated, literal. Free today; §13 is the paid-tier upgrade path — each row is a config flip, not a refactor. `// VERIFY:` fal REST base, model slugs, and response fields before Phase 3 ships.*
