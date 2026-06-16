# QA Report — Architect Loop

Target: **https://architect-loop.vercel.app** (prod) · Matrix: [02_TEST_CASES.md](../02_TEST_CASES.md)
Suite: [tests/e2e/](e2e/) (`npm run qa:e2e`) · Generated on branch `chore/qa-automation`.

## Gate runs (this branch)

| Gate | Result |
|---|---|
| `npm test` | ✅ 122/122 (16 files) |
| `npx tsc --noEmit` | ✅ clean |
| `npm run lint` | ✅ 0 errors (1 pre-existing warning: missing `useEffect` dep in project page) |
| `npm run build` | ✅ succeeds |
| `npx playwright test --project=no-auth` vs prod | ✅ 7/7 |
| `npx playwright test --project=authenticated` | ⏭ 12 skipped (no saved session yet — see below) |

## Status legend

| Status | Meaning |
|---|---|
| **AUTO-PASS** | Asserted automatically this run (Playwright vs prod, or Vitest) and passed |
| **AUTO-SKIP** | Fully automated, but gated: needs the one-time saved session (`npm run qa:session`) and/or `QA_LIVE_GEN=1`; runs unattended after that |
| **CODE-VERIFIED** | Verified by source audit in the prior QA pass (trusted per instructions); no automated assertion exists yet |
| **KNOWN-FAIL** | Pre-logged gap — asserted as failing on purpose, do not "fix" silently |
| **NEEDS-MANUAL** | A human must click (magic-link / visual / second account / destructive setup) |

## Matrix results

| ID | Status | Reason / assertion used |
|---|---|---|
| A1 | AUTO-SKIP + AUTO-PASS | `authenticated.spec.ts` — /dashboard renders with saved session, survives `page.reload()`. PKCE cookie write path now guarded by `auth-pkce.spec.ts` (verifier cookie persisted with `base64-` value, `path=/`, `SameSite=Lax`). Final email-click confirmation is manual |
| A2 | AUTO-PASS (mechanism) | `auth-pkce.spec.ts` read path — a present verifier is read at `/auth/callback` (exchange proceeds past the verifier check); missing verifier yields an actionable message. Real emailed-code confirmation is manual |
| A3 | AUTO-PASS | `no-auth.spec.ts` — GET /dashboard, `maxRedirects:0` → 307, `location` path `/login` |
| A4 | AUTO-PASS | `no-auth.spec.ts` — POST /api/versions, /api/qc, /api/fal, /api/uploads/sign, /api/projects + GET /api/spend, /api/projects → all 401 |
| A5 | NEEDS-MANUAL | Idle-session refresh timing not automatable headlessly; A1's reload + cookie-refresh partially covers it |
| A6 | AUTO-PASS | `no-auth.spec.ts` — /auth/callback?code=bogus → 307 to /login with non-empty `?error=` |
| B1 | NEEDS-MANUAL | Needs a brand-new user (fresh inbox) to see the empty state |
| B2 | AUTO-SKIP | `authenticated.spec.ts` — signed PNG upload → photoreal project → GET detail: exactly one base v0 carrying the source path |
| B3 | AUTO-SKIP | `authenticated.spec.ts` — lineart_render create → `project.input_kind === "lineart_render"` |
| B4 | AUTO-SKIP | `authenticated.spec.ts` — T2I create without upload → 200, `source_image_url` null, v0 `image_url` null |
| B5 | KNOWN-FAIL | Only `accept="image/*"` on the input; `/api/uploads/sign` signs any filename, no size/MIME enforcement. Logged last run — left as-is per instructions |
| B6 | NEEDS-MANUAL | Visual thumbnail-grid check |
| B7 | AUTO-SKIP | `authenticated.spec.ts` — PATCH `{action:"trash"}` → absent from GET /api/projects, present in `?trash=1` |
| B8 | AUTO-SKIP | `authenticated.spec.ts` — PATCH `{action:"restore"}` → back in active list |
| B9 | AUTO-SKIP | `authenticated.spec.ts` — DELETE after trash → 200, subsequent GET → 404 |
| C1 | AUTO-SKIP | `authenticated.spec.ts` — POST /api/uploads/sign → PUT real PNG to signed storage URL → 200 |
| C2 | AUTO-SKIP | `live-gen.spec.ts` (`QA_LIVE_GEN=1`) — persisted `image_url` is a storage path: no `fal.media`, no `https?:` prefix |
| C3 | AUTO-SKIP (partial) | `authenticated.spec.ts` — fresh signed URL serves 200. The ">1h re-sign" variant needs an aged node: manual or a later scheduled run |
| C4 | AUTO-SKIP | `authenticated.spec.ts` — same object URL stripped of signature → 400/401/403/404 |
| D1 | AUTO-PASS / AUTO-SKIP | Vitest: cost mode = exactly 1 cheapest adapter (Seedream). Live path: `live-gen.spec.ts` one real $0.03 generation (also passed once in the prior QA run) |
| D2 | AUTO-PASS | Vitest: `orchestrate fires onCandidate before onGraded` |
| D3 | NEEDS-MANUAL | 5-dim score pill is visual; scoring math itself is AUTO-PASS (24 QC tests) |
| D4 | AUTO-SKIP | `live-gen.spec.ts` — recorded `parent_id === v0.id`; selection logic also unit-tested |
| D5 | AUTO-PASS | Vitest: latency mode caps selection at 2 adapters |
| D6 | AUTO-PASS | Vitest: quality mode runs all eligible adapters |
| D7 | AUTO-PASS | Vitest: retries once, QC reasons appended to the refined prompt |
| D8 | AUTO-PASS | Vitest: QC throw → image kept as unscored soft draft, no retry wasted (also reproduced live in prior run) |
| E1 | AUTO-PASS + AUTO-SKIP | Vitest: T2I-no-source = Ideogram + Nano, Seedream excluded. UI variant: `authenticated.spec.ts` asserts the model `<select>` options on a fresh T2I project |
| E2 | CODE-VERIFIED | Hook feeds `current.signedUrl` as source; `hasSourceImage` re-derives the lineup (Vitest covers the with-source eligibility). Full silent-swap E2E needs a paid T2I run → in the manual checklist |
| E3 | AUTO-PASS | Vitest: T2I with source = Nano edit + Seedream eligible |
| E4 | KNOWN-FAIL | `adapters.ts:82` — Ideogram `style: "realistic"` hardcoded. Logged gap, left as-is |
| F1 | NEEDS-MANUAL | Multi-card UI interaction; per-card naming logic unit-tested (`generatorNames`) |
| F2 | AUTO-PASS | Vitest: runner respects concurrency limit (max 3 in flight) |
| F3 | AUTO-PASS | Vitest: `BatchOverBudget` thrown before any call, names over-budget card IDs |
| F4 | CODE-VERIFIED | Hook persists batch runs under a shared `batch_id`; timeline clusters by it |
| F5 | CODE-VERIFIED | Board runs don't advance the viewport anchor → every card's parent stays pinned |
| F6 | AUTO-PASS | Vitest: failing card isolated, other cards complete |
| G1 | AUTO-PASS | Vitest: quality fan-out runs all eligible on one instruction |
| G2 | CODE-VERIFIED | Hook saves **every** candidate with model label + shared `batch_id` |
| G3 | CODE-VERIFIED | `isWinner = candidate.modelId === winner.modelId` set on persist |
| H1 | CODE-VERIFIED | `handleRenderFinal`: same model pinned, `aspect_ratio`/`seedream_size` reproduced, `source:"final"` |
| H2 | CODE-VERIFIED | `parentVersionId: current.id` — final is a child of the draft |
| H3 | CODE-VERIFIED | `auto_2K → auto_4K` upgrade, other presets passed through |
| H4 | CODE-VERIFIED | Guard disables on base / no prompt / already-final / trashed / generating |
| H5 | AUTO-SKIP | `authenticated.spec.ts` J5 probe — 4K body → 403 `resolution_exceeded`, nothing forwarded |
| I1 | AUTO-PASS | Vitest: `parseDimensions` parses all five fields |
| I2 | AUTO-PASS | Vitest: consistency defaults to 1.0 with no source |
| I3 | AUTO-PASS | Vitest: consistency < 0.4 → capped 0.5 |
| I4 | AUTO-PASS | Vitest: adherence < 0.3 → capped 0.5 |
| I5 | AUTO-PASS | Vitest: weighted ≥ 0.75 passes → orchestrator returns winner (UI auto-advance is in the manual checklist) |
| I6 | CODE-VERIFIED | `passedThreshold:false` → `qcWarnVersionId` → banner, image kept; yellow-banner visual in manual checklist |
| J1 | AUTO-PASS | `no-auth.spec.ts` — POST /api/fal no session → 401 |
| J2 | AUTO-SKIP (best-effort) | `authenticated.spec.ts` — 15 harmless allowlist-rejected POSTs; passes on a 429, else inconclusive (in-memory limiter is per serverless instance) |
| J3 | AUTO-PASS + AUTO-SKIP | Vitest: 5 allowlist tests (blocks non-fal hosts/unknown models). Live probe: POST with `x-fal-target-url: https://example.com/...` → 403 `forbidden_target` |
| J4 | CODE-VERIFIED | Proxy checks `sumTodayCostUsd ≥ cap` → 402 before any forward; aggregation unit-tested (6 spend tests). Tripping it on prod would require real spend — not safe to automate |
| J5 | AUTO-SKIP | `authenticated.spec.ts` — allowlisted target + `{resolution:"4K"}`, **no prompt** → expect 403 `resolution_exceeded`; even if the gate were off, the promptless body cannot generate (no spend) |
| J6 | AUTO-SKIP | `live-gen.spec.ts` — `cost_usd ≈ 0.03` on the saved version; `/api/spend` delta ≥ +0.029 |
| J7 | AUTO-SKIP | `authenticated.spec.ts` — GET /api/spend → numeric `todaySpend` + `cap > 0` |
| K1 | CODE-VERIFIED | `buildTree` constructs hierarchy from `parent_id`; D4/H2 assert correct parenting at the data layer |
| K2 | NEEDS-MANUAL | Needs an aged node + a paid generation |
| K3 | NEEDS-MANUAL | Visual color coding |
| K4 | NEEDS-MANUAL | Viewport click interaction |
| K5 | NEEDS-MANUAL (visual) | Parse/persist logic AUTO-PASS (4 title tests); "appears once ready, no flicker" is visual |
| K6 | CODE-VERIFIED | Base v0 has no `feedback_text` → no title generated, no error path |
| L1 | AUTO-PASS | Vitest: 12 cache tests — same parent+instruction+resolution reuses the version; hook checks cache **before** any fal call. Note: `aspect_ratio` is not part of the key (logged quirk, unchanged) |
| M1 | AUTO-SKIP | `authenticated.spec.ts` — guessed UUID → 404 (RLS-invisible). Prior run also confirmed anonymous reads return empty. True two-account read in manual checklist |
| M2 | CODE-VERIFIED | RLS `with check` policies on all four tables scope writes to `auth.uid()`; two-account write probe in manual checklist |
| M3 | AUTO-PASS | `bundle-secrets.spec.ts` — all served `/_next/static` chunks: literal `FAL_KEY` value absent |
| M4 | AUTO-PASS | `bundle-secrets.spec.ts` — no JWT with `role:"service_role"` in any chunk; GEMINI/service-role literal values absent |
| N1 | NEEDS-MANUAL | Requires an exhausted fal balance; the `fal_balance` error classification is code-verified |
| N2 | AUTO-PASS (logic) | Vitest: `withModelTimeout` rejects past the limit; banner visual in manual checklist |
| N3 | AUTO-PASS (logic) | Vitest: all-adapters-fail → no winner + failures surfaced; alert visual in manual checklist |
| N4 | CODE-VERIFIED | 402/`daily_spend_cap_exceeded` → `daily_cap` error state; tripping the cap on prod costs real money |
| O1 | NEEDS-MANUAL | Zoom/pan gestures |
| O2 | NEEDS-MANUAL | Responsive layout |
| O3 | NEEDS-MANUAL | Browser download behavior |
| P1 | AUTO-PASS | Vitest: Nano text endpoint without source, `/edit` with source |
| P2 | AUTO-PASS | Vitest: Ideogram ineligible outside T2I-no-source |
| P3 | AUTO-PASS | Vitest: Seedream excluded in T2I phase 1 |
| P4 | AUTO-PASS | Vitest: 19 gen-controls tests — per-model aspect/size params |
| Q1 | AUTO-PASS (prior live probe) | Migrations 0001–0009 confirmed on prod via anon-key column/enum probes (prior run, trusted). The session-gated cases (B4, B7) re-exercise 0008/0009 columns every run |
| Q2 | NEEDS-MANUAL | Requires a staging DB with migrations deliberately missing |

**Totals:** 31 AUTO-PASS · 17 AUTO-SKIP (unattended once a session is saved; 2 of those also need `QA_LIVE_GEN=1`) · 14 CODE-VERIFIED · 2 KNOWN-FAIL (B5, E4) · 16 NEEDS-MANUAL.

## Unlocking the AUTO-SKIP rows (one-time, ~2 min)

```sh
npm run qa:session   # log in once via magic link in the opened browser
npm run qa:e2e       # everything except the paid generation
QA_LIVE_GEN=1 npm run qa:e2e   # + the single $0.03 Seedream run (D1/C2/J6/D4)
```

## Manual checklist (human-click only)

Copy-paste before a demo; everything else above is automated or accepted.

### A1/A2 — magic-link end-to-end (the PKCE flow)

> **Prerequisite (the actual fix for "code verifier not found"):** in Supabase →
> Authentication → URL Configuration, **Site URL** = the prod origin and **Redirect URLs**
> lists `https://architect-loop.vercel.app/**` AND `http://localhost:3000/**`. If the
> origin you land on isn't allowlisted, Supabase redirects to the Site URL — a different
> origin without the verifier cookie — and the exchange fails even in the same browser.
> See DEPLOY.md §1. The cookie write/read mechanism itself is covered automatically by
> `auth-pkce.spec.ts`; only the live email click below needs a human.

- [ ] **A1/A2 (localhost)** `npm run dev` → /login → request a link with a real inbox → open the
      link **in the same browser** → lands on /dashboard, no `?error=`, and a refresh stays logged in
- [ ] **A1/A2 (prod)** Same on `https://architect-loop.vercel.app` after this PR deploys
- [ ] **A5** Leave a tab idle >1h, navigate → still logged in, no flicker-logout
- [ ] **B1** Brand-new account → dashboard shows empty state + "New Project"
- [ ] **B6** Dashboard with ≥1 project → cards show thumbnail/placeholder, version count, date
- [ ] **D3** Generate in a project → QC score pill shows all 5 dimensions
- [ ] **E2** T2I project: generate from text → studio silently swaps to edit models (Seedream appears in picker) and the image becomes the source
- [ ] **I5/I6** One high-scoring gen auto-advances the viewport; one mid-scoring (0.5–0.75) shows the yellow banner but keeps the image
- [ ] **K2** Open a node older than 1h, Generate → new child created, image loads (also covers C3 re-sign)
- [ ] **K3/K4** Timeline: revise/board/compare/final nodes styled differently; clicking a node loads it
- [ ] **K5** Open a fresh generation → AI title appears once ready, no flicker
- [ ] **F1** Board: add 3 cards with distinct prompt/model/ratio → "Generate All" honors each
- [ ] **M1/M2** With a second account: try reading/writing the first account's project by UUID → denied
- [ ] **N1** (when fal balance is low) exhausted balance → clear "credits exhausted" message
- [ ] **N2/N3/N4** Banner visuals: timeout is retryable; all-failed alert lists failures; cap banner at daily limit
- [ ] **O1–O3** Zoom/pan, mobile stacking, download button
- [ ] **B5** *(KNOWN-FAIL)* non-image / oversized upload currently NOT rejected — confirm before relying on it
