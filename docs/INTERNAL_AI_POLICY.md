# Internal AI Acceptable Use Policy

| | |
|---|---|
| Applies to | Everyone who works on Cerion (founders, employees, contractors) and the AI agents working for them |
| Owner | The founder responsible for security and legal (one named person; set in the incident log) |
| Version | 1.0, effective 30 Sept 2026 |
| Review | Every 6 months, and whenever a new AI vendor, model or law comes into play |

This is the **internal** policy: how *we* use AI while building and running Cerion. The public
Acceptable Use Policy (`/legal/acceptable-use`) covers what *customers* may do with the product.
The two are linked (§9): what upstream model owners forbid has to reach the public policy.

## 0. Which market standard this follows

Most companies now publish an "AI acceptable use policy" built on three frameworks. We follow
all three because each fills a different gap and together they cost one document:

| Framework | What it asks for | Where it lands here |
|---|---|---|
| **ISO/IEC 42001:2023** (AI management systems) | Cl. 5.2: a top-level AI policy. Annex A: controls on AI policy (A.2), resources (A.4), data (A.7), use of AI systems (A.9) and third parties (A.10) | This document; the tool register (§2); vendor onboarding (§8) |
| **NIST AI RMF 1.0**, *Govern* function | Written policies, named roles, inventory of AI in use, third-party risk, incident response | §2, §7, §8, §10 |
| **EU AI Act, Art. 4** (AI literacy, applies since 2 Feb 2025) | Staff who use or operate AI must have enough knowledge of it; keep evidence | §11 |

Commercial templates (Strac, Aona, TrustCloud and similar) are adaptations of these frameworks.
This policy is written for an early-stage team: short, specific to our tools, and cheap to audit.
Full ISO/IEC 42001 certification only makes sense once enterprise customers ask for it. When they
do, this policy is the clause 5.2 artefact.

## 1. Principles

1. **A person owns every outcome.** AI drafts; a named person decides and is accountable.
2. **Data goes only where its class allows** (§3). If in doubt, treat it as the stricter class.
3. **Least privilege for agents.** An agent gets the smallest access that does the job, for the
   shortest time.
4. **Say when it's AI.** Nothing we publish passes AI output off as a photograph, a real customer
   or a human expert's work.
5. **Promises follow contracts.** We don't tell customers anything about a vendor (for example
   "they don't train on your content") until a signed agreement says so.

## 2. Approved tools

Only tools in this register may receive anything above *Public* data. Add a tool through §8.

| Tool (category) | Used for | Highest data class allowed | Conditions |
|---|---|---|---|
| Coding agents (Claude Code) | Code, reviews, migrations, docs, operations | Confidential; Secrets only through the platform's secret store, never pasted | §6 |
| Chat assistants, paid or business plans with training turned off | Research, drafting, fact-checking, prompt drafting | Internal | Turn off "improve the model" or history training |
| Chat assistants, free or consumer plans | Research on public information | Public | Nothing about customers, code or finances |
| Product text/vision AI (the QC critic, brief compiler, titles) | Running the product | Customer content | Paid tier only, because free tiers train on inputs (docs/LEGAL.md §3.2) |
| Image-model host (fal) and future routes | Running the product | Customer content | DPA with no training and stated retention (docs/ENGINE_AND_VENDORS.md §6) |

## 3. Data classes

| Class | Examples | Rule |
|---|---|---|
| **Public** | Published site copy, public docs, open-source code | Any tool |
| **Internal** | Roadmaps, docs in this repo, aggregate metrics, competitor research | Approved tools only |
| **Confidential** | Source code, database schema, vendor contracts and prices, unreleased features | Approved tools with training off; coding agents under §6 |
| **Customer content** | Uploads, drawings, prompts, renders, house styles, contact messages | Only the product's own processing routes and the training corpus under §5. Never into chat assistants, even to debug |
| **Personal data** | Emails, names, IPs, account records | As customer content. The Hub shows it; don't copy it anywhere else |
| **Secrets** | API keys, service-role keys, `CRON_SECRET`, tokens | Never pasted into any AI tool, prompt, commit, doc or chat. They live in the platform secret stores only |

A debugging tip: reproduce with the example project or synthetic data. Don't paste a real
customer's render or prompt into a chat to ask why it failed.

## 4. Prohibited uses

- Pasting Secrets or Customer content into a tool that §2 and §3 don't allow.
- Letting AI make **decisions about a person** without a human signing off: waitlist approval,
  suspension, refunds, answering a legal or data-protection request.
- Publishing AI-made **fake evidence**: testimonials, reviews, customer logos, "photos" of
  buildings that don't exist, or staff who don't exist.
- Using customer content for training outside §5, or using third-party model outputs to train a
  model where that model's terms forbid it (docs/LEGAL.md §5.2).
- Getting around a vendor's safety filters, rate limits or terms. That includes shared or pooled
  keys from unauthorised resellers.
- Naming our model vendors on public surfaces, beyond what the law requires (docs/LEGAL.md §1).

## 5. Customer content and the training corpus

- The only training source is the `training_corpus` view. It respects each user's Improve Cerion
  switch and each studio's lock.
- Only named people export it (Hub → Training data). Every export is logged. Exports are deleted
  within 12 months, so opt-outs and deletions drop out.
- Exports never go into chat assistants or third-party tools that aren't a contracted processor
  for training.
- A studio under a client NDA gets the lock on request, with no questions asked.

## 6. Coding agents

Agents write most of our code, so they get their own rules:

1. **Scope.** An agent session sees only the repositories and connectors it needs. Production
   access (database, hosting, storage) is granted per task, not by default.
2. **Human gates.** An agent may commit and push to its own branch. **Merging to `main`,
   applying a production migration, changing production environment variables or deleting data
   needs the owner's explicit OK in that session.** Branch protection enforces the merge rule.
   Admin bypass is for emergencies only and is logged.
3. **Secrets.** Agents never print, decrypt or copy secret values. If they generate one, it goes
   straight to the secret store and the scratch copy is deleted.
4. **Proof before push.** Tests, type check and lint must pass. Migrations run on a scratch
   Postgres first (`scripts/test-migrations.sh`). The agent reports what it verified and what
   it didn't.
5. **Attribution.** Agent commits carry the co-author trailer, so `git log` shows what an agent
   wrote.
6. **Personal addresses.** No personal email or phone number in code, pages or commits. Public
   pages use role inboxes from the environment. Tests enforce this.

## 7. Human review

| Output | Reviewed by | Before |
|---|---|---|
| Code and migrations | A person (a reviewer, or the owner's explicit OK) | Merge or production apply |
| Legal pages, pricing, public claims | The owner; counsel for material legal changes | Publication |
| Marketing images and videos | The owner | Publication; label AI visualisations as such |
| Customer-facing support replies drafted by AI | The person sending them | Sending |
| Security or incident conclusions | The owner | Acting on them |

## 8. Adding an AI vendor or model

1. Score the vendor on docs/ENGINE_AND_VENDORS.md §5. White-label, data terms and exit are pass or
   fail.
2. Get a DPA: no training on our inputs or outputs, stated retention, sub-processor list, and a
   transfer mechanism (SCCs, UK IDTA or DPF).
3. Read the model owner's **usage policy** and carry anything stricter into the public AUP (§9).
4. Update the Privacy Policy's processor categories and the AI page if what we tell users changes.
5. Add the vendor to §2 with its data-class ceiling.

## 9. Upstream policies we must pass on to customers

Our customers' prompts reach these models, so their rules bind us and, through the public AUP,
our customers. Re-check them when the vendor list changes:

| Model / service | Policy to follow | Status in the public AUP |
|---|---|---|
| Nano Banana Pro (Google) | Google Generative AI Prohibited Use Policy | Covered: illegal content, sexual content, harassment, deception, security abuse, provenance |
| Seedream (ByteDance / BytePlus) | BytePlus service terms and content rules | Covered by the same list; confirm when going direct |
| FLUX.1 [dev] derivatives (Black Forest Labs) | FLUX licence and usage policy; commercial use through the host's licence | Covered; self-hosting needs our own licence |
| Ideogram | Ideogram API terms | Covered |
| Coding and chat assistants (Anthropic, OpenAI, Google) | Each provider's usage policy | Internal only (§4) |

## 10. Incidents

**Report within 24 hours** to the owner. Report even if you're unsure it counts:

- Customer content, personal data or a secret was sent to a tool that wasn't allowed.
- A secret appeared in a prompt, log, commit or transcript.
- Harmful, infringing or wrong output reached a customer or a public page.
- An agent acted outside its scope, such as an unapproved merge, deletion or production change.
- A vendor reports a breach or changes its data terms.

Then: rotate any exposed secret first, contain the incident, and write it in the incident log
(what, when, data classes, who was affected, the fix). If personal data was involved, decide
within 72 hours of learning about it whether GDPR Art. 33 notification applies.

## 11. Training and AI literacy

- **Onboarding:** everyone reads this policy and the public AUP, and does one walkthrough of the
  tool register, the data classes and incident reporting. Record the date.
- **Refresh:** every 12 months, and whenever §2 or §9 change materially.
- **Evidence:** the dated record is our proof of AI literacy under EU AI Act Art. 4. Keep it with
  the incident log.

## 12. Related legal work (not part of this policy, but due)

**EU AI Act Art. 50 (transparency).** Providers of systems that generate synthetic images must
mark outputs in a machine-readable way. This applies from 2 Aug 2026, and a proposed Digital
Omnibus amendment may add a grace period. Nano Banana Pro outputs carry Google's invisible
watermark. Other models' outputs may carry no mark. Ask counsel whether Cerion is in scope as a
provider, and whether to add C2PA content credentials to exported renders.
