# Legal pages — how they work and what to confirm before launch

Internal. The public pages are `/legal` (hub), `/terms`, `/privacy`, `/legal/acceptable-use`,
`/legal/ai`, `/legal/cookies`, `/legal/security`, plus `/contact` and `/.well-known/security.txt`.
They are drafted to be accurate to the code as of 30 Sept 2026. **They are not legal advice — have
counsel in your jurisdiction review them before launch.**

## 1. Keeping suppliers private — lawfully

The public Privacy Policy names **categories** of processors, never companies. That is allowed:

- **GDPR / UK GDPR Arts. 13(1)(e) and 14(1)(e)** require telling data subjects the "recipients or
  categories of recipients". Categories satisfy it.
- **Art. 28(2) and (4)** apply to *business customers* acting as controllers: they must be told
  about sub-processors and given the chance to object to changes. Do this **contractually**, not
  publicly: the Data Processing Addendum (DPA) lists sub-processors (with locations) as an annex
  shared under confidentiality, and promises notice before changes. The hub page offers the DPA
  via `/contact?topic=sales`.
- **Access requests (Art. 15(1)(c))** can still ask "who received my data". Answer with categories
  by default; counsel's view is needed on whether a specific requester is entitled to names in your
  jurisdiction (the CJEU's *Österreichische Post* ruling, C-154/21, says the controller must name
  the actual recipients if the data subject asks, unless impossible or manifestly unfounded).
  **So names can't be hidden from a data subject who specifically asks** — plan for that: it's rare,
  it's one person, and it's a legal obligation, not a leak.
- **CCPA/CPRA**: categories of service providers suffice in the public notice.

Guardrail: `lib/site/__tests__/public-pages.test.ts` fails the build if any public page or
component names a supplier or contains a personal email address.

## 2. Configuration (all optional, all server-side)

| Env | Used for | If unset |
|---|---|---|
| `CERION_LEGAL_ENTITY` | Operator name in Terms, Privacy, footer | "Cerion" |
| `CERION_LEGAL_ADDRESS`, `CERION_COMPANY_NUMBER` | Controller identity (required by GDPR Art. 13(1)(a)) | Omitted |
| `CERION_GOVERNING_LAW` | Terms §Governing law | Generic "country where the operating entity is established" |
| `CERION_CONTACT_EMAIL`, `CERION_PRIVACY_EMAIL`, `CERION_SECURITY_EMAIL` | Shown as mailto links | Pages link to `/contact?topic=…` instead |

**Only role addresses** (hello@, privacy@, security@ on your domain). Never a personal inbox —
these are published. The contact form works with none of them set.

## 3. Must confirm before launch

1. **Entity details** set in env (Art. 13 requires the controller's identity and contact details).
2. **Provider no-training terms.** The Privacy Policy and AI page say we *require* providers not to
   train on customer content. Make that true in writing for every provider that sees prompts or
   images. In particular: **Google's Gemini API free tier uses submitted content to improve its
   products** — the QC / compiler / title calls must run on a **paid** tier (or Vertex AI) for the
   statement to hold. Check the image provider's current terms and retention (outputs are hosted on
   the provider's CDN temporarily) and get a DPA with each processor.
3. **Transfers.** Confirm each provider's transfer mechanism (SCCs / UK IDTA / DPF) and keep
   copies — the policy offers them on request.
4. **Retention promises** and what enforces them:
   - Render candidates purged within 30 days → the nightly `/api/cron/purge-outputs` job (needs
     `CRON_SECRET`; see DEPLOY.md). Check its `cron_purge_outputs` event appears daily.
   - Security logs ≤ 12 months, contact messages ≤ 24 months → **no automatic purge exists yet**;
     add a scheduled job (or purge manually) before relying on these statements.
   - Backups ≤ 30 days → check your database plan's backup retention.
5. **Age**: 18+ is stated. Fine for a B2B tool; keep sign-up copy consistent.
6. **Liability cap** (greater of 12 months' fees or USD 100), **governing law**, consumer carve-outs
   — counsel to adjust per jurisdiction, especially if you sell to consumers in the EU/UK.
7. **Plans, credits and billing** — the Terms (§Plans, credits and fees) now describe credits:
   a one-off trial grant that doesn't expire, monthly Studio credits that refill on the 1st and
   don't roll over, no cash value, one free trial per person or studio, and the daily included
   tool runs. Keep the wording in step with `tier_limits` (docs/ACCOUNTS_AND_USAGE.md §4.2). When
   billing launches, add the payment processor, renewal and cancellation terms, and check consumer
   law on unused prepaid credits (some jurisdictions restrict expiry of paid-for credit).
8. **Cookie list** (`/legal/cookies`) must track the code: auth session cookies, the Turnstile
   cookie when enabled, and the three localStorage/sessionStorage keys listed. Adding analytics or
   any non-essential cookie requires a consent banner first (ePrivacy/PECR).
9. **Machine-readable marking of AI images (EU AI Act Art. 50(2), from 2 Aug 2026).** Ask counsel
   whether Cerion is in scope as a provider, and whether to add C2PA content credentials to
   exported renders. See docs/AI_POLICY.md §5.

## 4. Updating the pages

- Dates: `SITE.legalUpdated` in `lib/site/company.ts` (one place for all documents).
- Material changes: the Terms promise 30 days' notice, the Privacy Policy 14 days. Email users
  (or show an in-app notice) before the change date.
- The AI page reads model names and prices from the registry — adding a model updates it
  automatically; add a line to `MODEL_ROLES` in `app/legal/ai/page.tsx` for its description.

## 5. Using customer content to train Cerion's models ("Improve Cerion")

What shipped (product migration 0033): a per-account switch, **on by default**, disclosed at
sign-up and in the Terms (§Your content → Improving Cerion), Privacy Policy (purposes table, AI
section, retention) and AI page (§Improving Cerion); switchable in Account at any time; an operator
lock (Hub → Training data) for studios whose agreement keeps them out; and a service-only
`training_corpus` view that includes a render only if the project owner **and** its author allow
it, the project isn't in the trash, and it's a generated version. The Hub exports it as JSONL,
rebuilt fresh each time, with no account identifiers, and every export is logged.

"Non-commercial" is not the test: training Cerion's own models is a use *for our business*. What
makes it lawful is permission and transparency, which is what the above provides. Before relying on
it, confirm with counsel:

1. **Legal basis in the EU/UK.** We rely on legitimate interests with an easy right to object (the
   switch), which the EDPB accepts for AI development when the balancing test holds (Opinion
   28/2024). Write the legitimate-interests assessment down. Some counsel will advise consent
   (off by default) for EU users — decide per market.
2. **Upstream model terms — the biggest risk.** Several model providers forbid using their
   outputs to develop competing models. Renders made by third-party models (e.g. Google's, ByteDance's)
   may not be usable to train *our own image model*; check each provider's terms before any such
   training. House-style adapters trained on top of an open model via a host's commercial licence are
   a different question — check that licence too (FLUX.1 [dev] itself is non-commercial).
3. **Customer confidentiality.** Architects' drawings are often under client NDAs. Offer the lock
   to any studio that asks, and put the exclusion in business agreements/DPAs by default.
4. **Personal data inside content.** Photos can contain people, faces and addresses; prompts can
   name clients. Keep training access restricted to named people, and filter or blur where needed.
5. **Dataset hygiene.** The policies promise datasets are rebuilt at least every 12 months so
   opt-outs and deletions drop out — delete old exports on that schedule.

## 6. AI Acceptable Use Policy

`/legal/acceptable-use` is the single AI Acceptable Use Policy for everyone: users, shared-project
members, API users and Cerion's own team. docs/AI_POLICY.md maps it to ISO/IEC 42001, NIST AI RMF
and the EU AI Act. It also lists what enforces each promise and the upstream model policies the
page must cover.
