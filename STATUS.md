# Where Cerion stands

Last updated: 1 Oct 2026. Update this page whenever something ships or a decision is made.

## The two repos

| Repo | What it is | Live at | Stack |
|---|---|---|---|
| `cerion-architecture-agent` (this one) | The product: landing page, studio, accounts, credits, public legal pages | architect-loop.vercel.app | Next 15, Supabase, R2, fal |
| `cerion-hub` | The internal console: approve users, set plan limits, watch the site, alerts, inbox | Vercel, behind a password gate | Next 16, Prisma on libSQL, and the product's Supabase through the service role |

Both repos share one Supabase project. The Hub only talks to it through server-side routes.

## What's live

- **Product:** `main` at #45, deployed. Credits and plans, the waitlist-first launch, and the phone landing are live.
- **Database:** migrations 0026–0038 are applied. 0036 (credits and plans) on 30 Sep; 0037 (waitlist place in line and plan question) and 0038 (approval time and the funnel) on 1 Oct, all verified.
- **Plans** (edit them in Hub → Limits):

  | Plan | Credits | Refill | Price | Included precision runs |
  |---|---|---|---|---|
  | Trial | 500 | once, never expires | free | 0 |
  | Studio | 800 | 1st of each month | $19/mo | 1 a day |
  | Operator | unlimited | — | — | unlimited |

- **Access: waitlist-first, live since 1 Oct.** Sign-ups are open and auto-approve is off (Hub → Site Status): new accounts land on the waitlist with their place in line and the plan question, and wait for approval in Hub → Waitlist.
- **Phones:** their own landing at `/` (a tap-to-revise demo, how it works, the four workflows, features, plans and FAQ; no 3D) and a "tablet & computer" notice instead of sign-in, sign-up and the studio. Tablets and computers get the full site.
- **Service-wide backstop:** $10 a day. Everyone pauses if the day's total cost reaches it.
- **Crons:**
  - `/api/ping` daily;
  - `/api/cron/train-loras` daily at 03:00;
  - `/api/cron/purge-outputs` daily at 04:30.

## Open right now

| Item | State | Next step |
|---|---|---|
| **Waitlist operations** (Hub PR #11) | 0038 is applied; the Hub PR (approval email, "approve next N", founding badge, sign-up funnel) is open | Merge it, then set `RESEND_API_KEY` and `EMAIL_FROM` on the Hub to turn the email on. |
| **Render engine balance** (Hub PR #11) | The engine is prepaid; at $0 every render fails | Merge, set `FAL_ADMIN_KEY` on the Hub (alerts below $20 or 3 days of runway), and turn on auto top-up in the engine's billing settings. |
| **Company email** | No domain yet, so no `hello@` address | Buy or register a domain, route mail with Cloudflare Email Routing, send through Resend (free tiers). |
| **Billing** | Not built. An operator moves a user to Studio by hand in the Hub. | Decide prices ([docs/PRICING.md](docs/PRICING.md)), then build the payOS VietQR checkout. |
| **Approving people** | Each sign-up waits in Hub → Waitlist, oldest first | Approve gradually; the first 100 are founding members (Studio at 20% off for 12 months, once billing exists). |
| **Team plan** | Recommended, not built. "Team" is one of the waitlist answers (PRICING §4, Team). | Build seats and pooled credits after billing, if enough firms pick it. |
| Studio worst-case margin | Fixed on 1 Oct: 800 credits and 1 included run a day (worst case about $11.60 of $19) | — |
| Hub `dev.db` | A local SQLite file is committed and bundled into every Hub function as a fallback database | Confirm production uses Turso (`TURSO_DATABASE_URL`), then delete `dev.db` and its `outputFileTracingIncludes` entry. |

## Features by status

**Core, and what the pitch rests on:**
- the studio loop: brief, generate, QC, versions, compare;
- precision tools: structural lines and depth, Surgical Fill, 4K Enhance;
- projects and history;
- share links, client comments and approval;
- credits and plans;
- the landing, legal pages and contact form.

**Built but unproven.** Each is a candidate to pause until real users ask for it:

| Feature | Where | Ongoing cost |
|---|---|---|
| House-style learning (LoRA training cron, flywheel capture) | `lib/flywheel`, `/api/cron/train-loras` | Training runs cost money whenever a firm qualifies |
| Model evaluation harness | `lib/eval`, `scripts/eval.ts` | None unless run |
| Headless render API and SketchUp plugin | `app/api/headless`, `plugins/` | Per render, in credits |
| Boards, batches and folder batch | `app/(app)/boards`, `batch`, `lib/board` | None |
| Insights and image analysis | `app/(app)/insights`, `ImageAnalysisPanel` | None |
| Improve-Cerion training corpus, and Hub → Training | `lib/flywheel`, Hub `control` | Storage |
| Team and collaborate | `app/(app)/team`, `collaborate` | None |

The README's "Open bet" still applies: **don't build more platform until three architects say "I'd pay".**

## Where the docs are

| Doc | For |
|---|---|
| [README.md](README.md) | Setup and running locally |
| [SPEC.md](SPEC.md) | Architecture and data model |
| [DEPLOY.md](DEPLOY.md) | Env vars, migrations, deploy steps and the order to apply them |
| [docs/ACCOUNTS_AND_USAGE.md](docs/ACCOUNTS_AND_USAGE.md) | Sign-up, approval, credits, the ledger, limits |
| [docs/PRICING.md](docs/PRICING.md) | Plan economics and Vietnamese market research |
| [docs/ENGINE_AND_VENDORS.md](docs/ENGINE_AND_VENDORS.md) | The engine gateway, models and vendor independence |
| [docs/LEGAL.md](docs/LEGAL.md), [docs/AI_POLICY.md](docs/AI_POLICY.md) | Legal pages and the AI Acceptable Use Policy |
| [docs/AGENT_PLAYBOOK.md](docs/AGENT_PLAYBOOK.md) | How this repo is built (one phase = one branch = one PR) |
| [tests/TEST_CASES.md](tests/TEST_CASES.md) | Acceptance matrix for the e2e suite |
| [docs/archive/](docs/archive/) | Old design specs, kept for history |

## Cleanup log

**30 Sep 2026, product repo:**
- Removed dead code and tooling:
  - `FeedbackComposer` (unused);
  - a broken duplicate vitest config;
  - the unused `@eslint/eslintrc`.
- Removed finished one-off scripts:
  - the R2 storage migration;
  - the thumbnail backfill;
  - the auth-redirect fixer;
  - two ad-hoc checks, `verify-diag` and `verify-ledger`.
  - All of them are still in git history.
- Removed stale docs: the June QA report and the June usage audit (superseded by ACCOUNTS_AND_USAGE).
- Moved the playbook and test matrix out of the root, and moved the logo source file to `docs/brand/`.
- Stripped stray tool markup from the ends of README and SPEC.

**30 Sep 2026, Hub:**
- Removed 13 unused UI kit components, 6 unused packages, two ad-hoc Supabase test scripts, a one-off retheme script and the default Next.js SVGs.
- Archived the old agent plans and specs.
