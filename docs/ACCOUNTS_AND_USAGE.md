# Accounts, Cerion Hub sync, and usage — the model

Written 2026-09-30, before the structural changes it describes, from a read of both repositories
(`architect-loop` = the Cerion product, `cerion-hub` = the operator console). It is the reference
for *who owns which piece of data* and *how usage is charged*; the code comments point back here.

---

## 1. What exists today (audit)

### Two apps, one customer database

| | Cerion (this repo) | Cerion Hub |
|---|---|---|
| Role | The product architects use | Operator console (monitoring + Product → Control) |
| Customer data | Supabase project (Postgres + Auth) | **None of its own.** Reaches the product Supabase with the service-role key (`lib/product-db.ts`) |
| Own data | — | Turso/Prisma: operators, checks, issues, events, digests |
| Accounts | Supabase Auth end users | Hub *operators* (separate by design: operators are not customers) |

There is no replication between two customer stores. "Sync" between Cerion and the Hub therefore
means: **both apps read and write the same rows, and the database must keep the invariants.**
Today it doesn't, in several places:

| # | Finding | Where | Consequence |
|---|---|---|---|
| A1 | No `auth.users → profiles` trigger. The profile row is created lazily by an upsert in `app/(app)/layout.tsx` on every app page render. | layout | A user who signs up but hasn't opened the app has no profile. The Hub papers over it: its **GET** `/api/control/users` *writes* missing profiles and rewrites emails (`reconcileProfiles`). Read path with side effects; two writers racing on the same rows. |
| A2 | Hub looks users up by listing **every** auth user (10 × 1000 pages) and filtering in memory. | `cerion-hub/lib/product-users.ts` | O(n) per request, silently truncates past 10k users; a concurrent create for the same email is not handled (second `createUser` errors out). |
| A3 | Profile email is copied once and never follows an email change. | layout upsert | Hub search and metrics show stale emails until the Hub's read path "repairs" them. |
| A4 | Two overlapping "subscription" fields: `profiles.plan` (`studio`, display only) and `profiles.tier` (`trial`/`paid`/`admin`, drives caps). | 0012, 0023 | The account menu shows **"Studio plan" to a trial user**. The Hub edits `tier` only. |
| A5 | Tier caps live only in the product's env vars. | `lib/usage/limits.ts` | The Hub can change a tier but can't show what that tier allows or what a user has left. Changing a cap needs a redeploy. |

### Usage / limits

The server-side foundation is good: `spend_ledger` (0027) is service-role-only, written at trusted
chokepoints, and is what the cap reads. The problems are around it:

| # | Finding | Where | Consequence |
|---|---|---|---|
| U1 | **Check-then-act race.** The proxy sums the ledger, decides, forwards to fal, and only *then* inserts the ledger row. | `app/api/fal/[[...path]]` | A "Compare" run fans out 2–4 model submits in parallel; each sees the same pre-run total and all pass. With $0.45 of $0.50 spent, three $0.15 submits all go through → $0.90. |
| U2 | Admission rule is `spent >= cap → block`, ignoring the cost of the request being admitted. | `lib/usage/enforce.ts` | $0.49 spent of $0.50 still admits a $0.15 render. Overshoot on every boundary. |
| U3 | `GET /api/limits` resolves the cap against `DAILY_SPEND_CAP_USD` (legacy, default **$2**) while enforcement uses the tier cap (trial **$0.50**). `PUT` accepts up to $1000 and reports "Saved — limit is now $1000/day". | `app/api/limits`, account page | The account page tells a trial user their limit is $2 (or $1000) while generation is blocked at $0.50. |
| U4 | `GET /api/usage` returns `dailyCap` from the same legacy env. | `app/api/usage` | A third, different cap figure. |
| U5 | Board preflight does `todaySpend + estimate > cap` with `cap = null` for admins; `x > null` is `x > 0`. | `lib/board/runner.ts` | **Admins can never run a board batch** (always "over budget"). |
| U6 | The budget badge only exists on the project page; the dashboard types `cap` as `number` (it is nullable); nothing refetches after a generation. | UI | Usage shown in one place, updated on a 30 s timer, stale right after the action that changed it. |
| U7 | Headless (CAD) route checks the cap, runs a multi-model render, then records the total. | `app/api/headless/render` | Same race as U1, over a larger amount. |

Things that are fine and are kept: the ledger itself, the global backstop, the profiles privilege
guard (0026), the email-verified gate on spend, the rate limiter, the fal target allowlist.

---

## 2. Source of truth, per piece of data

| Data | Source of truth | Written by | Read by |
|---|---|---|---|
| Identity: id, email, password, email confirmation, MFA | `auth.users` (Supabase Auth, product project) | Supabase Auth (sign-up/in), Hub via Auth admin API | everything |
| Profile row existence + email mirror | `profiles`, **maintained by DB triggers** from `auth.users` | triggers only | product, Hub |
| Access: `approved`, `tier` | `profiles` | service role only (Hub; product admin routes). Browser writes are pinned by the guard trigger. | product gates, Hub |
| Plan label shown to the user | **derived from `tier`** | — | UI (`profiles.plan` is deprecated; kept, no longer read) |
| Self-imposed daily limit | `profiles.daily_spend_cap_usd` | the user (`PUT /api/limits`), clamped to the tier ceiling | enforcement |
| Tier ceilings | `tier_limits` table | Hub (Control → Limits) | enforcement (SQL), product UI, Hub, landing page |
| Global daily backstop | `site_settings.daily_spend_cap_global_usd` | Hub | enforcement (SQL) |
| Auto-approve new sign-ups | `site_settings.auto_approve_signups` | Hub | the sign-up trigger |
| Spend (usage) | `spend_ledger` (append-only, service role only) | **only** the `spend_*` SQL functions | `spend_status()` → product + Hub |
| Usage history for charts | `render_versions.cost_usd`, `events` | product | insights/heatmap only — never for enforcement |
| Operators | Hub's own DB | Hub | Hub |

Cross-system identifier: **`auth.users.id`**, everywhere. Email is an attribute (unique in Auth,
mirrored to `profiles.email` with a case-insensitive index so the Hub can find a user by email
without scanning Auth).

Env vars (`DAILY_SPEND_CAP_*`) remain only as the fallback used when the new functions aren't
deployed yet, so the app keeps enforcing during a rollout.

---

## 3. Identity lifecycle

```
Sign up (Cerion /signup) ─┐                       ┌─ Hub "Add member" (Auth admin API)
                          ▼                       ▼
                   INSERT auth.users  ── trigger ──▶ INSERT profiles (tier=trial,
                                                      approved = site_settings.auto_approve_signups)
                          │
      email confirmed ────┤  (spend requires a confirmed email — unchanged)
      email changed   ────┴── trigger ──▶ UPDATE profiles.email
```

* **New account** — the trigger runs in the same transaction as the Auth insert: either both rows
  exist or neither does. There is no "account without profile" state left to reconcile.
  `ON CONFLICT DO NOTHING` makes it idempotent with the Hub's own upsert.
* **Hub creates a member** — `createUser` (trigger makes the profile) → service-role upsert of
  tier/approved. If the second step fails the account exists with safe defaults (trial,
  unapproved) and re-running "Add member" converges (lookup by email is idempotent). A concurrent
  create for the same email gets "already registered" and falls through to the sync path.
* **Existing login** — nothing to sync: the app reads `profiles` on each request. The layout no
  longer writes on every render; it only inserts if the row is somehow missing (belt and braces
  for projects where the migration hasn't been applied).
* **Approval / tier change in the Hub** — takes effect on the user's next request (gates read the
  row per request, no caching). The waitlist page polls and lets the user in as soon as they're
  approved; the usage meter refetches on focus and after every generation.
* **Revocation mid-generation** — already-admitted model submits finish; the next submit is
  refused with `not_approved`.
* **Deletion** — Auth delete cascades to `profiles`, projects, ledger.
* **Drift detection** — the Hub's user list is now a pure read. It flags anything the invariants
  should make impossible (`profile_missing`, `auth_missing`); "Repair" is an explicit POST.

---

## 4. Usage model

> **Since 0036 users see credits, never dollars** (§4.2). The table below describes the ledger
> mechanics, which are unchanged: every run is still reserved, released or settled the same way.
> Before 0036 the per-user limit was the daily dollar cap described here.

**Unit (before 0036):** estimated USD per UTC day, the figure the ledger stores.

**Limit (before 0036):** `cap = min(tier_limits[tier], profile self-cap)`; admin = uncapped; plus
the global backstop across all users. Resets at 00:00 UTC.

**Charging points** (all server-side, all through SQL functions):

| Event | Function | Behaviour |
|---|---|---|
| Browser submits a model job through `/api/fal` | `spend_reserve(user, cost)` **before** forwarding | Serialised per day by an advisory lock: `spent + cost ≤ cap` is checked and the row inserted atomically. |
| fal rejects the submit / is unreachable | `spend_release(id)` | The reservation stops counting (row kept, `released_at` set, for audit). |
| fal accepts | — | Reservation stands; fal's `request_id` is attached for reconciliation. |
| Headless CAD render | `spend_reserve(worst case)` → render → `spend_settle(id, actual)` or `spend_release(id)` | Never overshoots, charges what was actually spent. |
| Gemini call (QC, compile, enhance, title) | `spend_record(user, cost)` after the call | Cost is only known afterwards; sub-cent; counts toward the cap. |

**Admission rule:** allowed iff `spent + cost ≤ cap`. So:

| Edge case | Result |
|---|---|
| Remaining exactly $0 | Blocked (`exhausted`), even for a $0.03 model. |
| Remaining > 0 but below this model's cost | Blocked with the model's cost and the remaining figure, so the UI can say which cheaper option still fits. |
| Remaining below zero | Impossible through reservations. Can arise from post-hoc Gemini records or an operator lowering a tier mid-day; displayed as $0 left / `exhausted`, never negative. |
| N concurrent submits | Serialised; exactly as many admitted as fit. (Tested against Postgres with parallel sessions.) |
| Failed generation | Submit rejected → released, costs nothing. Accepted by fal then failed in its queue → stays charged (fal may bill it; conservative for the operator, bounded by one model cost). |
| Cancelled / timed-out on the client | The browser stops waiting; fal's `startTimeout` expires queued jobs. The accepted submit stays charged, same reasoning. |
| Retried generation | A retry is a new submit and a new charge — fal bills it too. The studio's cache avoids re-running an identical instruction on the same parent. |
| Partially completed compare run | Each model is its own reservation; only the ones fal accepted count. |
| Refresh / network drop during a generation | Charges are booked server-side at submit, so the meter is correct after reload. A reservation whose function died before it could release stays counted (fail-safe), is visible in the ledger without a `request_id`, and ages out at the daily reset. |
| Sync delay | There is none to hide: the meter reads the same ledger the gate writes, and refetches right after each run. |
| Frontend tampering | The browser can neither read nor write the ledger, `tier`, or `approved`; the cap is evaluated in SQL on every submit. The UI state is a projection, never the gate. |

**What the user sees** — one `UsageStatus` object from `GET /api/spend`, used everywhere
(header meter, dashboard, project page, account page, board preflight):

| State | Shown | Next action offered |
|---|---|---|
| `ok` | spent / cap, ≈ renders left, reset time | — |
| `low` (< 20% left) | meter turns amber | "Use a cheaper model" hint |
| `exhausted` | meter red, Generate disabled with the reason | wait for reset (local time), raise own limit if it's below the plan ceiling, or request more (logs an `upgrade_requested` event the Hub shows next to the user) |
| `paused` | self-set limit is $0 | "Resume" → Account → Usage |
| `global_paused` | service-wide backstop reached | honest message, reset time |
| `uncapped` | spent today only | — |

### 4.1 Plan-included tools (0035)

Four tools are **included in the plan** instead of drawing on the daily budget: Structural
Lines, Structural Depth, Surgical Fill and 4K Enhance (`includedInPlan` in
lib/engine/models/registry.ts). They are the precision steps architects repeat most, and they
cost us $0.05–0.12 a run. Charging for them discourages the behaviour that makes the product
good: checking a render against its drawing, fixing one area, finishing at 4K.

* **Allowance:** `tier_limits.included_daily` runs per UTC day. Trial 3, Studio 25, admin NULL
  (unlimited). Operators change it in the Hub → Limits. It doesn't carry over.
* **Booking:** `spend_reserve_included(user, cost, …)` runs under the same advisory lock as
  `spend_reserve`. It checks the **global backstop first**, because included runs still cost us
  money. It then counts today's `included = true` rows against the allowance and inserts one
  more, with the real cost.
* **When the allowance is used up** (`included_exhausted`), `reserveRun` (lib/usage/ledger.ts)
  falls back to `spend_reserve` and the run is metered at its normal price. The same happens
  before 0035 is applied (the function is missing), so the code can ship first.
* **Accounting:** `spend_status`, `spend_status_many` and `spend_reserve` leave `included` rows
  out of the user's `spent`. The global total includes them. `spend_status` adds
  `included_used` / `included_limit`. Release and settle work unchanged.
* **Not included:** headless CAD renders and API runs are always metered. So are the other
  models, even when an included tool runs in the same batch. The studio prices a mixed batch the
  way the server books it (`meteredCost` in lib/usage/status.ts).

| Edge case | Result |
|---|---|
| Budget exhausted, allowance left | Included tools still run (`canRunIncluded`); every other model is blocked. |
| Allowance used up, budget left | The tool runs and is charged at its normal price. The card says "$0.05 — today's included runs are used". |
| Global backstop reached | Everything stops, included tools too. |
| Batch of 3 Structural Lines with 2 left | 2 included, 1 metered, and the estimate shows $0.05. |
| Failed submit | `spend_release` frees the allowance slot the same way it frees budget. |
| Tier changed mid-day | The new allowance applies from the next run; runs already used still count. |

### 4.2 Credits and plans (0036)

The product decision (30 Sept 2026): hide per-model prices and sell plans. Users see **credits**;
dollars stay on the ledger for the operator.

| Plan | Price | Credits | Included tool runs |
|---|---|---|---|
| Trial | Free | 500, once — never refill, never expire (≈ $5 of our cost) | 0 (precision tools take credits) |
| Studio | $19 / month | 800 a month, refilled on the 1st (UTC); unused ones don't roll over | 1 a day |
| Operator | — | unlimited | unlimited |

All of these live in `tier_limits` (`credits`, `credit_period` = `month`/`once`,
`price_usd_month`, `included_daily`) and are edited in Hub → Limits; the public pricing reads the
same row.

* **Credit prices** are per model in the registry (`credits`): Seedream 3, Ideogram 8, Nano Banana
  Pro 15, structural models and Surgical Fill 5, 4K Enhance 12. They're set independently of our
  cost so a vendor price change needn't reach users. **Our cost per model is server-only**
  (`lib/engine/models/costs.ts`); a test fails if any browser-reachable module imports it.
* **Booking:** `spend_reserve_credits(user, cost_usd, credits, …)` takes the day lock (the global
  backstop is a daily dollar sum) and then a per-user lock (credits span days), checks
  `used + credits ≤ grant` and inserts the row with `credits` and `plan`. Refusal:
  `credits_exhausted` with used/limit/refill date; the 402 body carries credits only.
* **Per plan:** rows record the plan they were charged to, so upgrading from the trial starts the
  Studio month fresh instead of subtracting the trial's usage.
* **Headless renders** reserve their worst case in credits and settle down to the models that
  produced an image (`spend_settle_credits`, which can only lower a charge).
* **Included tools** are unchanged (§4.1): free while the day's allowance lasts, then their credit
  price.
* **Removed:** the per-user daily dollar limit in Account (credits are prepaid and bounded). The
  column stays; the credit path ignores it.
* **Billing** isn't wired yet: an operator moves a user to Studio in the Hub. Stripe (or similar)
  would set `profiles.tier` from its webhook and, ideally, anchor the monthly period to the billing
  date instead of the 1st.

**Economics at the defaults.** Studio's 800 credits cost us at most ~$8 of models; 1 included tool
run a day at most ~$3.60 a month (all 4K). A heavy user costs ~$11.60 of $19; a typical one far
less. (Studio launched at 600 credits and 3 runs a day, a worst case of ~$16.80; changed on 1 Oct,
see docs/PRICING.md §2.)
The trial's 500 credits equal ~$5 of our cost once. Watch the global backstop
(`site_settings.daily_spend_cap_global_usd`, $10 by default): many trial sign-ups on one day reach
it, and it then pauses everyone. Raise it in Hub → Limits as sign-ups grow.

### 4.3 Waitlist-first launch (0037)

Two Hub switches (Site Status) decide how people get in, and the public pages follow them
(`lib/landing/launch.ts`):

| Sign-ups | Auto-approve | Mode | What visitors see |
|---|---|---|---|
| open | on | `open` | "Get started"; new accounts go straight into the studio |
| open | **off** | `waitlist` | "Join the waitlist"; pricing reads "Launch pricing"; the founding offer |
| closed | — | `closed` | Sign-ups paused; members can still log in |

In `waitlist` mode an account is created as usual (0029), lands on `/waitlist` and waits for an
operator to approve it in the Hub. The waitlist page shows:

* **Place in line:** `waitlist_position()` returns 1 + the unapproved accounts that joined earlier,
  for the signed-in user only (SECURITY DEFINER, `authenticated` only), or NULL once approved.
* **The launch-plan question:** Student / Solo / Studio / Team / Not sure, at the planned prices, then who
  would pay (me / my firm). Saved by `PUT /api/waitlist/interest` to the user's own row
  (`profiles.plan_interest`, `payer`, `interest_at`, with CHECK constraints). RLS already lets a
  user write their row; `profiles_guard` keeps `tier`/`approved` out of reach. The Hub shows the
  answers per user and in total.
* **The founding offer** (`FOUNDING_OFFER`): the first 100 members let in get Studio at 20% off for
  12 months. It's a promise on the public pages, so honour it when billing starts.

**Phones** (`lib/device.ts`, `lib/auth/routePolicy.ts`): the studio needs a bigger screen, so the
middleware treats phones (by User-Agent; iPads and Android tablets count as tablets) differently:

* `/` is rewritten to `/m`, a light landing: still renders, the plans, and a "send me the link"
  button. No scroll story, no studio replica, no 3D.
* `/login`, `/signup`, `/update-password` and every studio page redirect to `/mobile?from=…`, a
  notice that Cerion runs on tablets and computers.
* Still open on phones: share links (a client reviewing a render), `/waitlist` (someone who
  confirmed their email there), legal pages, contact, and every API route.

### 4.4 Running the waitlist (0038, Hub)

* **Who's next:** Hub → Control → Waitlist lists people oldest first with their place in line.
  Approve one at a time, or "Approve next N" (up to 50 per click).
* **`profiles.approved_at`:** stamped by the `trg_profiles_stamp_approved` trigger when `approved`
  goes false → true, cleared on revoke, and never taken from the client (a user can't backdate
  their own row). Existing approved rows were backfilled with `created_at`.
* **Founding members:** the first 100 non-operator accounts by `approved_at` (the `FOUNDING_OFFER`
  promise). The Hub shows a "Founding" badge and the seats used.
* **"You're in" email:** the Hub sends it on approval, only to people who were waiting, with the
  founding line when it applies. It needs `RESEND_API_KEY` and `EMAIL_FROM` in the **Hub's**
  Vercel env; without them approval still works and the Hub says "email not set up". Until it's
  set up, the `/waitlist` page opens the studio by itself once the person is approved.
* **Funnel:** `control_funnel()` (SECURITY DEFINER, `service_role` only) counts signed up →
  confirmed email → approved → made a render → active in the last 7 days, plus waiting and
  joined this week. Operators are excluded.

---

## 5. Scale-up notes

* The advisory lock serialises reservations for one UTC day across all users (the global cap
  needs a consistent total). Each critical section is one indexed `SUM` + one insert, well under
  a millisecond at current volume. If that ever becomes the bottleneck, replace the `SUM` with a
  `spend_daily(user_id, day, spent)` counter row updated conditionally — the function signatures
  don't change.
* Hub user search now goes through `profiles` (indexed). Auth metadata (last sign-in, confirmation)
  is fetched only for the users on the page.
