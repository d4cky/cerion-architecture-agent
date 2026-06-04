# Agent Playbook — Driving Architect Loop with Claude Code, Cursor, CI & GitHub

This repo is the **source code for Phases 0–5** (scaffold → DB → auth → engine+proxy → upload/create → client loop). It runs end to end locally. This playbook is how you take it forward **with agents**, under **continuous testing/integration**, while **coworking on GitHub**.

> Source of truth for *what* to build = `SPEC.md`. Source of truth for *how it's built so far* = `README.md`. Agents should read both before touching code.

---

## 1. First: get it onto GitHub (10 min, once)

```bash
cd architect-loop
npm install            # generates package-lock.json — COMMIT IT (CI uses `npm ci`)
npm test               # sanity: engine tests should pass
git init && git add -A && git commit -m "chore: phases 0-5 skeleton"
gh repo create architect-loop --private --source=. --remote=origin --push
# (or create on github.com and: git remote add origin <url> && git push -u origin main)
```

Then on GitHub:
1. **Settings → Collaborators** → add your cowork partner.
2. **Settings → Branches → add rule** for `main`: require a PR, require the **CI** check to pass before merge.
3. Add repo secrets later only if you wire E2E (CI doesn't need `FAL_KEY` — it never calls fal).

> Commit `package-lock.json`. Without it, CI's `npm ci` fails and "reproducible" breaks.

---

## 2. Coworking workflow (humans + agents on the same repo)

**One phase = one branch = one PR.** Never let an agent work on `main`.

```
main (protected, always green)
 └─ feat/phase-6-approve         ← Claude Code
 └─ feat/phase-7-dashboard       ← Claude Code
 └─ ui/phase-7-canvas-polish     ← Cursor (you, hands-on)
```

Loop per task:
1. `git switch -c feat/phase-N-x`
2. Agent implements **one prompt** from §5, writes/updates tests, runs them locally.
3. Agent opens a PR (the template auto-loads the acceptance checklist).
4. **CI gates the merge** — typecheck + lint + unit tests + build must pass.
5. Human reviews the `// VERIFY:` items and the acceptance boxes, merges.
6. Next branch starts from fresh `main`.

Conventional commits (`feat:`, `fix:`, `test:`, `chore:`) so history reads cleanly for two people.

---

## 3. Continuous testing & integration (what's wired now)

**CI (`.github/workflows/ci.yml`)** runs on every push to `main` and every PR:

| Step | Command | Catches |
|---|---|---|
| Typecheck | `tsc --noEmit` | type drift, bad refactors |
| Lint | `next lint` | dead code, unsafe patterns |
| Unit tests | `vitest run` | engine logic regressions |
| Build | `next build` | broken imports, RSC/client mistakes |

**Test foundation already in repo:** `lib/engine/__tests__/orchestrator.test.ts` covers best-of-N selection, retry-then-flag, cost-mode single-model, and callback ordering. It uses **dependency injection** (`orchestrate(input, cb, { adapters, grade })`) — **zero network, zero mocks**. That's the pattern agents copy for new tests.

**The green-gate rule (tell every agent):** *no PR is "done" until `npm test` and `npx tsc --noEmit` pass locally.* Agents that can run commands (Claude Code) must run them before opening the PR.

**Coverage to grow next (prompts in §5):** route validation (zod), the `selectAdapters` eligibility by `inputType`, and—later—Playwright E2E for the full loop.

---

## 4. How to drive agents well (prompt hygiene)

- **Point, don't paste the world:** start prompts with *"Read `SPEC.md` §X and `README.md`."* The repo is the context.
- **One phase per prompt.** Scope creep = bad PRs.
- **Always include the acceptance check** — it's the agent's definition of done.
- **Demand tests + green CI** in the same prompt, not as a follow-up.
- **`// VERIFY:` stays human.** Instruct agents to surface them, never to silently guess fal slugs/shapes.
- **Claude Code builds the system; Cursor shapes the experience.** Don't ask Cursor to run a 5-file backend phase, or Claude Code to pixel-tune an animation.

---

## 5. Prompt library (copy-paste, in order)

### P1 — Phase 6: approve + optional final re-gen  · **Claude Code** · `feat/phase-6-approve`
```
Read SPEC.md and README.md. We're on Phase 6.

Task: complete the approve flow.
- The route app/api/versions/[versionId]/approve/route.ts exists but only sets status='approved'.
- Add an optional "final" hi-res re-generation: when a draft version is approved, the CLIENT
  should be able to trigger orchestrate() again with resolution:'final', mode:'quality', then
  POST the result to /api/versions as a child of the approved version.
- Wire an "Approve" button into the canvas page that calls the approve route, and a
  "Render final" action that runs the final re-gen via useGenerateLoop.

Constraints: free-tier rules in SPEC §14 hold. final resolution must stay behind MAX_RESOLUTION
(it will be blocked by the proxy until the env flips — that is expected; surface a clear message).
Do NOT touch the orchestrator's model logic.

Tests: add a vitest covering that mode/resolution are passed through correctly (DI pattern).
Acceptance: approve sets status; "Render final" produces a child version OR shows the
'resolution_exceeded' message on free tier. `npm test` + `tsc --noEmit` green.
Open a PR using the template.
```

### P2 — Phase 7a: dashboard + upload UI  · **Claude Code** · `feat/phase-7-dashboard`
```
Read SPEC.md and README.md. Phase 7 (data/flows only — leave visual polish to Cursor).

Task:
- Dashboard (app/(app)/dashboard/page.tsx): list projects via GET /api/projects; "New project" flow.
- New-project flow: file picker -> POST /api/uploads/sign -> uploadToSignedUrl(path, token, file)
  with the Supabase browser client -> POST /api/projects { title, inputKind, sourcePath }
  -> redirect to /projects/[id].
- Use TanStack Query for fetching/caching.

Constraints: no FAL_KEY or service-role on client; keep components functional (Cursor polishes later).
Tests: none required for UI, but add a zod test for the projects create schema.
Acceptance: from a clean login you can upload an image, create a project, land on its canvas,
run the loop. `npm test` + build green. PR via template.
```

### P3 — Phase 7b: canvas UX polish  · **Cursor** · `ui/phase-7-canvas-polish`
```
@components/canvas @app/(app)/projects/[projectId]/page.tsx @hooks/useGenerateLoop.ts

Polish the loop experience (no backend changes):
- Skeleton/optimistic state the instant Generate is pressed.
- Candidates fade in as they arrive; animate the "✓ best match" badge when QC lands.
- Make the version timeline a clear branch view; highlight current + approved.
- Responsive: sidebar collapses under the render below 1024px.
Keep it tasteful and fast. Don't change data flow or types.
```

### P4 — Phase 8: deploy  · **Claude Code** · `chore/deploy`
```
Read SPEC.md §12. Prepare for Vercel Hobby + Supabase free.
- Verify no module-level code requires secrets at build time.
- Add a short DEPLOY.md: env vars to set in Vercel (mark FAL_KEY + service-role NON-public),
  run both migrations in Supabase, create private 'renders' bucket, set Auth redirect URLs,
  pin function region near users, add a daily keep-alive cron (Hobby) to avoid Supabase idle-pause.
Acceptance: `npm run build` passes with only public dummy envs; DEPLOY.md is followable end to end.
```

### P5 — Grow test coverage  · **Claude Code** · `test/coverage`
```
Read README.md §3. Add vitest coverage (DI / no network):
- selectAdapters eligibility: text_in_image excludes seedream; latency caps at 2; quality uses all.
- qc.ts safeJson parsing: handles ```json fences and malformed output -> score 0.
- validation.ts: recordVersionSchema rejects bad UUID / non-url falImageUrl.
Acceptance: new tests pass; total `npm test` green; no real fal/Supabase calls.
```

### P6 — Resolve the `// VERIFY:` items  · **Claude Code** · `fix/verify-fal`
```
Goal: make the engine actually call fal. Find every `// VERIFY:` (grep -rn "VERIFY").
- Confirm current fal model slugs for Nano Banana Pro, GPT Image 1.5, Seedream at fal.ai/models.
- Confirm the @fal-ai/client proxy contract (header name) and the per-model response image path.
- Update adapters.ts/qc.ts/proxy accordingly. Then run: npx tsx scripts/engine-smoke.ts <render-url>.
Acceptance: smoke test returns a real winner + score + cost. Report any slug that changed.
```

### P7 — Add/swap a model (recurring template)  · **Claude Code**
```
Add model <NAME> (fal slug <SLUG>) to lib/engine/adapters.ts ONLY.
Define supports()/estimateCostUsd()/generate(); add to ALL_ADAPTERS. Do not touch the orchestrator.
Add a selectAdapters test proving it's eligible for the right inputTypes. `npm test` green.
```

### P8 — Hardening (when you scale)  · **Claude Code** · later
```
Read SPEC.md §13. Swap lib/ratelimit.ts in-memory limiter for Upstash Redis behind the same
checkRateLimit() signature. No call-site changes. Add a test for the limiter. Document the new env.
```

---

## 6. Suggested sequence

1. **§1 GitHub setup** → push, CI goes green on the skeleton.
2. **P6 (VERIFY)** → make the engine real; smoke test passes. *(Do this early — everything depends on it.)*
3. **P2 → P1** → full create+loop+approve usable.
4. **P3** in Cursor → make it feel good.
5. **P5** → lock behavior with tests.
6. **P4** → deploy. Put it in front of an architect.
7. **P7 / P8** → ongoing as models change and load grows.

> Every step lands as a PR, gated by CI. Two people (or you + an agent) can run different prompts on different branches in parallel without stepping on each other — the protected `main` stays green throughout.
