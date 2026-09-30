# AI Acceptable Use Policy: how it's kept true

**The policy itself is public: `/legal/acceptable-use`** (app/legal/acceptable-use/page.tsx).
There is one policy for everyone. It covers account holders, everyone on a shared project, plugin
and API users, and Cerion's own team. There is no separate internal version. This file is for
maintainers: which standard each part follows, what makes each promise true, and what to update
when something changes.

## 1. Why this shape

"AI acceptable use policy" is the market term. The usual templates (Strac, Aona, TrustCloud and
similar) adapt three frameworks, and the public page follows all three:

| Framework | What it asks for | Where it is on the page |
|---|---|---|
| ISO/IEC 42001:2023, cl. 5.2 and Annex A (A.2 policy, A.7 data, A.9 use of AI, A.10 third parties) | A top-level AI policy with data rules, rules on use and rules for suppliers | Principles, What to put into Cerion, Rules that come with the models, How Cerion uses AI |
| NIST AI RMF 1.0, *Govern* | Named responsibility, human oversight, supplier risk, incident reporting | Check before you rely on it, Practices and shared projects, Reporting |
| EU AI Act Art. 4 (AI literacy, since 2 Feb 2025) and Art. 50 (transparency, from 2 Aug 2026) | Trained staff, with evidence; AI-generated images disclosed and machine-readably marked | How Cerion uses AI (training record), Misleading use of renders (labels, marks) |

## 2. Promises and what enforces them

| Promise on the page | What makes it true | Owner action |
|---|---|---|
| Customer content is processed only by the systems that run the Service | Engine gateway; outputs on our storage (docs/ENGINE_AND_VENDORS.md §1) | Team never pastes customer content into chat assistants, even to debug. Reproduce with the example project instead |
| Secrets never go into an AI tool | Secrets live only in Vercel, Supabase and Cloudflare secret stores | Coding agents never print, decrypt or copy secret values. Rotate on any exposure |
| A person approves every change before it ships | Branch protection on `main`; production migrations applied only on the owner's OK | Coding agents push to their own branch only. Admin bypass for emergencies only |
| A small, named group can access training data; every export is logged | Service-only `training_corpus` view; Hub export logging (docs/LEGAL.md §5) | Keep the list of named people in the incident log; delete exports within 12 months |
| New models and suppliers are checked first | docs/ENGINE_AND_VENDORS.md §5 (partner scorecard) | Signed DPA with no training and stated retention before customer content flows. **fal is still open: §6 there** |
| Everyone on the team is trained, with a record | A dated line per person in the incident log | On joining, then every 12 months, and when models or suppliers change materially |
| Reviewed at least every 12 months | This file | Next review due by 30 Sept 2027, or sooner on a new model, supplier or law |

## 3. Upstream usage policies to track

The public page says the model owners' restrictions are part of the policy. It doesn't name
suppliers (lib/site/__tests__/public-pages.test.ts forbids it). Track them here:

| Model | Upstream policy | Covered by |
|---|---|---|
| Nano Banana Pro | Google Generative AI Prohibited Use Policy | Content, Misleading use (including provenance marks), Rules that come with the models |
| Seedream | BytePlus / ByteDance service terms and content rules | Same sections |
| FLUX.1 [dev] structural and fill LoRAs | Black Forest Labs licence and usage policy (commercial through the host) | Same sections, plus "no competing models" |
| Ideogram | Ideogram API terms | Same sections |

When a model is added, read its owner's policy. Add anything stricter to the public page before
the model goes live.

## 4. Incident log

Keep one private log with an owner. Record what happened, when, the data affected, who was
affected, and the fix. Rotate exposed secrets first. For personal-data breaches, decide within
72 hours whether GDPR Art. 33 notification applies (the public security page promises it).

## 5. Open items

- **Art. 50(2) marking.** Nano Banana Pro outputs carry the owner's invisible watermark; other
  models' outputs may not. Ask counsel whether Cerion is in scope as a provider, and whether to
  add C2PA content credentials to exported renders. The page already forbids users from
  stripping marks.
- **fal DPA** (docs/ENGINE_AND_VENDORS.md §6). Until it's signed, the page's supplier-checking
  promise is incomplete for the main image host.
