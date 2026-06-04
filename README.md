# Architect Loop — Skeleton (Phases 0–5)

> **Updated:** now covers **Phases 0–5** — scaffold, DB, auth, engine+proxy, **upload + create project**, and the **client loop UI** (`useGenerateLoop`, canvas, candidate grid, version timeline, `POST /api/versions`). The full loop runs end to end locally.


Free-tier, client-orchestrated revision loop for architectural visualization.
Built from `infrastructure-build-spec-v2-free-tier.md`. This repo covers **Phases 0–3**:
scaffold, DB, auth, and the guarded fal proxy + multi-model auto-QC engine.

## What's here
- **Phase 0** scaffold: Next.js 15 (App Router), TS strict, Tailwind, React Query.
- **Phase 1** DB: `supabase/migrations/0001_init.sql` + `0002_rls.sql`.
- **Phase 2** auth: Supabase magic-link, session middleware, route guard.
- **Phase 3** engine: `app/api/fal/[[...path]]` proxy (auth + rate-limit + allowlist + resolution cap + key injection), env-aware `lib/falClient`, and `lib/engine/*` (`orchestrate()` with progressive callbacks).

## Setup
```bash
npm install
cp .env.example .env        # fill Supabase keys + FAL_KEY
# In Supabase: run both files in supabase/migrations, then create a PRIVATE bucket named "renders".
npm run dev                 # http://localhost:3000  -> redirects to /login
```

## Phase 3 acceptance (run before building further)
```bash
npx tsx scripts/engine-smoke.ts "https://your/sample-render.png"
# Expect: candidate + graded lines per model, then a WINNER with score + cost.
```
Before this passes, resolve every `// VERIFY:` (fal model slugs, response shape, proxy header).

## Phase 4–5 acceptance (the full loop)
1. `npm run dev`, sign in, then create a project via `POST /api/uploads/sign` → upload → `POST /api/projects`.
2. Open `/projects/<id>`, type feedback, hit **Generate**.
3. Expect: candidate images appear progressively, a `✓` score badge lands on the best, and a new version persists to the `renders` bucket + shows in the timeline.

## Hard rules (do not break)
- `FAL_KEY` lives ONLY in the proxy. Never in a client bundle.
- Never persist a raw fal image URL — download to the `renders` bucket first (Phase 5).
- RLS on every table; ownership re-checked in mutating routes.
- Loop runs at `draft`; `final` only on approve. Add/swap models in `lib/engine/adapters.ts` only.

## What's next (not in this skeleton)
Phase 6: approve route is stubbed (`/api/versions/[id]/approve`) — wire the optional `final` hi-res re-gen.
Phase 7: dashboard + upload UI + canvas polish (a **Cursor** job).
Phase 8: deploy (Vercel Hobby + Supabase free). See `SPEC.md`.

---

## How to build this with Cursor + Claude Code (use them for what each is best at)

**Claude Code** = the builder. Repo-wide, runs commands, multi-file changes, executes whole phases.
- Hand it the spec: *"Implement Phase 4 from infrastructure-build-spec-v2-free-tier.md. Stop at the acceptance check."*
- Let it: scaffold, write migrations, wire routes across files, run `npm`, run the smoke test, fix build/type errors, do git commits per phase.
- Best for Phases 0–4 (infra/backend) and Phase 8 (deploy), plus any cross-cutting refactor.

**Cursor** = the shaper. In-editor, tight visual loop, inline edits, fast iteration with you watching.
- Best for Phases 5–7: the canvas UX, progressive-reveal feel, optimistic UI, Tailwind polish — anything where you judge the result by eye and iterate in seconds.
- Use `@file` / `@folder` context to tweak one component, ask about a function, or make a small targeted change.

**The efficient division**
| Work | Tool |
|---|---|
| Execute a whole phase from the spec | Claude Code |
| Run migrations / smoke test / build / deploy | Claude Code |
| Cross-file refactor, add a new model adapter everywhere | Claude Code |
| Tune the loop UI, animations, layout, responsive feel | Cursor |
| Quick inline fix while the app is running | Cursor |
| Understand/navigate the codebase | Cursor |

**Rule of thumb:** Claude Code *builds the system*; Cursor *shapes the experience*.
Both treat the two spec `.md` files as the source of truth, and every `// VERIFY:` comment
is your human checkpoint — confirm against fal.ai before shipping that line.
