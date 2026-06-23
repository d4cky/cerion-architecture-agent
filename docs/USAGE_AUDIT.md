# Usage / Cost / Abuse-Prevention Audit

Branch: `feat/usage-tracking` — audit performed 2026-06-23, read-only pass before any code changes.

Scope: what exists today for metering spend, enforcing caps, and preventing abuse. Blunt about gaps.
Status legend: **exists** (works as needed) · **partial** (present but incomplete/wrong default) · **missing**.

## TL;DR corrections to the task's assumptions

- The daily spend cap is **already per-user**, not global. `sumTodayCostUsd` uses the RLS-scoped
  client, so it only ever sums the *calling user's* rows. Phase 2A is therefore *tier-ify + log +
  lower the default + rename the error code*, not "convert global → per-user".
- There is **no global backstop cap** at all. Phase 4.3 is genuinely missing and is the biggest hole
  (1000 signups × $0.50 = $500/day is currently unbounded above the per-user level).
- **No Anthropic API is used anywhere in product runtime.** All in-product AI is Google Gemini
  (`gemini-3.1-flash-lite`). Anthropic only appears in the dev harness, not shipped code.
- Generation runs **in the browser** via the fal proxy. Failures never reach our server, so failed
  generations currently produce **no row and no event** — a real audit gap.

---

## 1. Spend aggregation — `lib/spend.ts`

| System | Status | File:line | Gap |
|---|---|---|---|
| `aggregateCost(rows)` | exists | [lib/spend.ts:3](../lib/spend.ts#L3) | Pure sum of `cost_usd`, null-safe, string-coercible. Fine. |
| `sumTodayCostUsd(supabase)` | partial | [lib/spend.ts:9](../lib/spend.ts#L9) | Sums `render_versions.cost_usd` for today (UTC) via the **RLS-scoped** client → per-user by construction. **Does NOT include AI (Gemini) cost.** **Does NOT include failed generations** (no row exists). No global variant. |

Scope = **per-user, fal renders only**. AI calls and failures are invisible to the cap.

## 2. Fal proxy guards — `app/api/fal/[[...path]]/route.ts`

Six guards, in order ([route.ts:34-105](../app/api/fal/[[...path]]/route.ts#L34)):

| # | Guard | Status | Threshold / env | Gap |
|---|---|---|---|---|
| 1 | Auth required | exists | — | `supabase.auth.getUser()`; 401 if absent. **No email-verification check** — an unconfirmed user passes. |
| 2 | Rate limit | exists | `RATE_LIMIT_PER_MIN` (default **10**)/min | Keyed `${user.id}:fal` → **per-user ✓**. Distributed via Postgres RPC, in-memory fallback per warm instance (known limit). Only gates non-GET. |
| 3 | Target allowlist | exists | — | `isFalProxyTargetAllowed`; 403 `forbidden_target`. |
| 4 | Daily spend cap | partial | `DAILY_SPEND_CAP_USD` (default **2**) | **Per-user already.** But: default $2 (task wants $0.50 trial); env name is `DAILY_SPEND_CAP_USD` not `..._PER_USER_USD`; error is `daily_spend_cap_exceeded` not `spend_cap_exceeded_per_user`; **rejection NOT logged to events**; **no tier selection**; **no global backstop**; AI cost not counted. |
| 5 | Resolution cap | exists | `MAX_RESOLUTION` (default **draft**) | `DRAFT_MAX_PIXELS = 1024×1024`. Blocks Nano 2K/4K and Seedream `auto_2K`/`auto_4K`/large WxH. 403 `resolution_exceeded`. |
| 6 | Key inject + forward | exists | `FAL_KEY` | Server-only; forwards passthrough headers. |

**Second fal entry point:** `app/api/headless/render/route.ts` (CAD bridge) duplicates guards 1/2/4
([headless/render/route.ts:46-70](../app/api/headless/render/route.ts#L46)) using the **service**
client + manual ownership. Same per-user cap, same $2 default, same missing tier/global/logging. Any
cap change must touch **both** paths.

## 3. Spend API — `app/api/spend/route.ts`

| System | Status | File:line | Gap |
|---|---|---|---|
| `GET /api/spend` | exists | [spend/route.ts:6](../app/api/spend/route.ts#L6) | Returns `{ todaySpend, cap }` for the caller only. Auth-gated, no admin/global view. Cap from profile-or-default. AI cost not included. |
| `GET /api/usage` | exists | [usage/route.ts:12](../app/api/usage/route.ts#L12) | Per-user lifetime/month/30-day rollups from `render_versions`. No global/admin view. |

No operator-wide visibility exists anywhere.

## 4. `render_versions.cost_usd` — is it always written?

| Path | Status | File:line | Gap |
|---|---|---|---|
| `POST /api/versions` (web) | exists | [versions/route.ts:46](../app/api/versions/route.ts#L46) | Cost derived **server-side** from `estimateLoopCost(model, resolution)`, ignores client value (good — can't spoof $0). Falls back to client value only for unknown models. |
| `POST /api/headless/render` | exists | [headless/render/route.ts:129](../app/api/headless/render/route.ts#L129) | Writes `out.totalCostUsd` from the orchestrator. |
| **Failed generation** | **missing** | — | Generation/QC fail in the **browser**; no `/api/versions` call is made → **no row, no event**. Multi-candidate board fan-out that partially fails records only the winner; burned losers are invisible unless the winner's cost includes them (it does not — only winner cost is saved). **The events table is the only possible audit trail for failures, and nothing writes it.** |

## 5. `events` table — what's logged?

Schema [0001_init.sql:40](../supabase/migrations/0001_init.sql#L40): `{user_id, project_id, version_id, type, payload jsonb, created_at}`. RLS = own rows only ([0002_rls.sql:16](../supabase/migrations/0002_rls.sql#L16)).

| Event type | Where | Status |
|---|---|---|
| `generate_done` | [versions/route.ts:82](../app/api/versions/route.ts#L82) | exists — payload `{model, score, cost, passedThreshold}` |
| `headless_render` | [headless/render/route.ts:137](../app/api/headless/render/route.ts#L137) | exists — `{camera, model}` |
| **failure / cost=0** | — | **missing** |
| **`ai_call` (Gemini)** | — | **missing** |
| **rejections** (cap/rate/allowlist) | — | **missing** — guards return 4xx silently |
| **`suspicious_input`** | — | **missing** |

`logEvent` helper exists ([lib/events.ts:3](../lib/events.ts#L3)) and works; it's just under-used.

## 6. Fal model cost estimates — `lib/engine/adapters.ts`

Per-model, **flat (not per-resolution)** — `estimateCostUsd: (r) => const` ignores `r`
([adapters.ts:334-385](../lib/engine/adapters.ts#L334)):

| Model | $/gen | Notes |
|---|---|---|
| nano-banana-pro (edit/text) | 0.15 | same price for 1K draft and 4K final — **under-counts final** |
| seedream v4.5 edit | 0.03 | |
| ideogram v2 | 0.08 | |
| flux-control canny/depth | 0.05 each | |
| flux-lora-fill | 0.05 | |
| clarity-upscaler | 0.12 | [adapters.ts:229](../lib/engine/adapters.ts#L229) |

Gap: estimates are **hardcoded constants**, ignore resolution, and have no provenance/date. They look
order-of-magnitude plausible vs fal.ai/pricing but should be re-verified and ideally split draft/final
(out of scope for this PR — noted as TODO; conservative flat values do not *under*-cap dangerously
except for 4K nano).

## 7. Anthropic / Gemini API usage

| System | Status | File:line | Gap |
|---|---|---|---|
| Anthropic | n/a | — | **Not used in product runtime.** No tracking needed. |
| Gemini — prompt enhance | exists call, **no tracking** | [prompt/enhance/route.ts:48](../app/api/prompt/enhance/route.ts#L48) | `maxOutputTokens: 400`. Cost untracked, uncapped (only rate-limited 20/min). |
| Gemini — prompt compile | exists call, **no tracking** | [prompt/compile/route.ts:53](../app/api/prompt/compile/route.ts#L53) | `maxOutputTokens: 1200`. Untracked. |
| Gemini — QC grader | exists call, **no tracking** | [qc/route.ts:155](../app/api/qc/route.ts#L155) | Vision call, `maxOutputTokens: 256`. **Not even rate-limited.** Per-instance cache only. Untracked. |
| Gemini — version title | exists call, **no tracking** | [lib/title/generate.ts:33](../lib/title/generate.ts#L33) | Fire-and-forget after each save. `maxOutputTokens: 24`. Untracked. |

Model everywhere: `gemini-3.1-flash-lite` ([lib/gemini/auth.ts:54](../lib/gemini/auth.ts#L54)). No price
table exists (`lib/pricing/` absent). Per-call cost is sub-cent (flash-lite + tiny token caps), but it
is **completely unmetered and outside the spend cap** — a scripted attacker can hammer `/api/qc`
(no rate limit) for free-to-them, costly-to-us inference.

## 8. Abuse-vector status (Phase 4)

| Vector | Status | Note |
|---|---|---|
| Stolen `FAL_KEY` | exists | Only in proxy + `lib/falClient.ts` (server) + headless. `tests/e2e/bundle-secrets.spec.ts` asserts no secret/service-role JWT in client chunks. **Confirm still green** before merge. |
| Authed-user burn | partial | Per-user cap exists but default $2 + no tier. |
| Scripted signup + burn | **missing** | **No global cap. No email-verification gate on fal. No bot check.** Highest-priority hole. |
| Prompt injection / system-prompt theft | partial | Prompt length capped 2000 in most schemas ([validation.ts](../lib/validation.ts)) but **QC `instruction` has no max** ([qc/route.ts:20](../app/api/qc/route.ts#L20)). No control-char/jailbreak stripping, no `suspicious_input` logging. |
| DDoS | n/a | Vercel edge only (Hobby = limited). Out of scope; Cloudflare is the post-validation answer. |

---

## Gap summary → work order

1. **Global daily cap backstop** (`DAILY_SPEND_CAP_GLOBAL_USD`, default $10) — *missing, highest risk*.
2. **Tier-based per-user cap** (`profiles.tier` trial/paid/admin; $0.50/$5/∞) + lower default, rename
   error to `spend_cap_exceeded_per_user`, **log rejection to events**.
3. **AI cost tracking** — `lib/pricing/aiCosts.ts`, log `ai_call` events, fold into the daily total.
4. **Failure logging** — guarantee a `cost_usd=0` event with `failure_reason` (server chokepoint = proxy).
5. **Email-verification gate** on fal/headless before any spend.
6. **Prompt hardening** — cap QC instruction length, strip control/jailbreak patterns, log `suspicious_input`.
7. **Operator visibility** — `/admin/usage` + `/api/admin/usage` (admin-gated in middleware, service-role reads).

Deferred (documented, not built): Upstash Redis rate-limiter (cross-instance), Cloudflare Turnstile
bot check (needs external account + login-UI change), per-resolution fal estimates, Cloudflare-in-front DDoS.
