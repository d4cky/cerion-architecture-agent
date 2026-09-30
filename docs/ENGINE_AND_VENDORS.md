# The engine, the vendors, and how to depend on no one

Internal. How Cerion keeps its suppliers private, what is still observable, and the plan for
getting from "one aggregator runs every model" to "we choose where each model runs, and can walk".

## 1. How the provider is hidden (shipped)

```
Browser ──{ model: "nano-banana-pro", input }──▶ POST /api/engine/jobs
          ◀── { job: <sealed token> } ──────────   auth · verified email · rate limit · approval
                                                   · draft cap · spend reservation
                                                   └─▶ lib/engine/providers/catalog.ts → Provider.submit()
Browser ──poll──▶ GET /api/engine/jobs/<token> ──▶ Provider.check()
          ◀── { status, imageUrl: our CDN } ──────  done → output copied to outputs/<user>/… on R2
```

| Surface | Before | Now |
|---|---|---|
| Browser network calls | `/api/fal` with `x-fal-target-url: queue.fal.run/fal-ai/…`, fal request ids, fal status URLs | `/api/engine/jobs` with neutral keys; AES-256-GCM sealed job tokens (opaque, tamper-proof, user-bound) |
| Image URLs the browser sees | `v3.fal.media/…` for every candidate | Our CDN only |
| Browser JS bundles | fal SDK + `fal-ai/…` endpoint ids in the registry | Neither. `lib/engine/providers/**` is `server-only`; a test fails if any client-reachable module imports it or contains provider strings |
| Masks, CAD captures | Uploaded to fal storage | Uploaded to our storage |
| House-style weights | `/api/projects/:id/lora` returned the weights' fal URL | Resolved server-side from `styleProjectId`; `firm_loras.lora_url` column-revoked from browsers (0031) |
| 4K enhance | Returned `{ requestId, modelId: "fal-ai/clarity-upscaler" }` | Sealed token; now also reserves its price like any render |
| Stored model ids (`render_versions.model_used`) | `fal-ai/nano-banana-pro/edit`… | `nano-banana-pro`… (0031 migrates history) |
| Events (users could read their own) | `provider: "fal"`, target URLs, upstream error text | Browsers can no longer read events (0031); new payloads are neutral and scrubbed; the account export strips operational fields |
| Error messages | Upstream detail forwarded (`${modelId}: ${detail}`) | Coarse codes: `invalid_input`, `content_blocked`, `engine_unavailable`, `generation_failed` |
| QC / title routes | Echoed upstream AI errors in `detail` | Logged server-side only |
| Public pages | Privacy named every vendor | Categories only (see docs/LEGAL.md for why that is lawful and where names still must be given) |
| `/api/ping` | Listed fal endpoint ids | Lists neutral keys |

### Still observable — know these

1. **Model display names.** "Nano Banana Pro" and "Seedream 4.5" name the *model owners*
   (Google, ByteDance) — a deliberate product choice. They don't reveal the host.
2. **Infrastructure hostnames.** The browser talks to `*.supabase.co` (auth/data) and loads images
   from the R2 public URL. Fix: serve the CDN from a custom domain (`cdn.<your-domain>`) and use a
   custom domain for Supabase (paid add-on) — both are configuration, no code change beyond env.
3. **Output fingerprints.** An expert can sometimes recognise a model from its look. Nothing to do
   here, and it reveals the model, not the vendor.
4. **The repository** names vendors in code and internal docs, by necessity. Keep it private.
5. **A data subject's access request** can require naming recipients (CJEU C-154/21). Rare; plan
   for it rather than fight it.

## 2. Where we depend on one vendor today

| Dependency | Risk | Current mitigation |
|---|---|---|
| One aggregator runs every image model | Price changes, outages, account lock ("exhausted balance"), policy changes, it could see our volumes and build a competitor | The gateway: swapping is now a catalog change, not a rewrite |
| One AI text/vision provider for compile, QC, titles | Same, plus free-tier data terms | QC/compile already have fallbacks; move to a paid tier |
| House-style training on the aggregator | Weights stored on their CDN | Copy trained weights to our storage (next step below) |

## 3. The plan

**Phase 0 — done (this change).** Neutral keys, provider interface, sealed tokens, outputs on our
storage, server-side style resolution. Switching a model's host = one `Provider` implementation and
one line in `lib/engine/providers/catalog.ts`.

**Phase 1 — failover and a second host (1–2 weeks).**
- Add a second `Provider` (another aggregator, or a model owner's own API — Phase 2).
- Give each model an ordered list of routes: `routes: [primary, fallback]`. On submit, skip a route
  whose circuit breaker is open (N `engine_unavailable` in M minutes); on refusal, try the next.
  The job token already carries the provider name, so polling follows whichever route ran it.
- Record the route per job (the ledger's `request_target` already holds it) and chart success
  rate, p50/p95 latency and cost per provider in the Hub.
- Copy trained house-style weights to our storage when training completes, and pass that URL.
- Custom domains for the CDN and Supabase (see §1.2).

**Phase 2 — buy from the model owners (1–2 months).** Aggregators add a margin and sit between
us and the terms that matter. Go direct where the owner sells access:
- *Nano Banana Pro* is Google's Gemini image model: available through the Gemini API and Vertex AI
  (enterprise terms, no-training commitments on paid tiers, regional processing, SLAs).
- *Seedream* is ByteDance's: sold internationally through BytePlus.
- *Ideogram* sells its own API.
Negotiate volume pricing once monthly spend justifies it. Each becomes a `Provider`; keep the
aggregator as the fallback route. Re-check each owner's current pricing, regions and data terms
before committing — they change often.

**Phase 3 — run the open models ourselves (when volume justifies).** The structural and fill
models are open-weight FLUX.1 derivatives. Options: serverless GPUs (pay per second, scale to
zero) or reserved GPUs once utilisation is steady.
- **Licences first.** FLUX.1 [dev] and its derivatives are under a **non-commercial** licence —
  self-hosting them commercially needs a licence from Black Forest Labs. FLUX.1 [schnell] is
  Apache-2.0. Check every checkpoint and LoRA before deploying it.
- **Break-even, roughly:** self-host cost per image ≈ GPU $/hour ÷ (images/hour × utilisation).
  At high utilisation that is a fraction of a cent to a cent per draft image, against $0.03–0.15
  via API — but idle GPUs cost the same as busy ones. Measure our real throughput and utilisation
  on a serverless trial before buying capacity.

**Phase 4 — our own model advantage.** The data flywheel (endorsed renders → house styles) is the
moat. Next: an architecture-tuned adapter trained on consented, endorsed renders across studios
(opt-in, in the Terms/AI policy first), evaluated with `npm run eval` against the golden set. A
model nobody else has is the only dependency that runs in our favour.

## 4. Vilao (vilao.ai) — evaluation, 30 Sept 2026

What it is (from its public pages; the site itself couldn't be opened from our build environment,
so confirm each point with them): a Vietnamese company running an **AI models marketplace** — 300+
models (Claude, GPT, Gemini, Grok, DeepSeek, Qwen, …) behind **one OpenAI-compatible API** — plus
GPU cloud, enterprise plans with volume pricing, and integration services.

**Where it fits Cerion, today:** the *text and vision* side — QC critic, brief compiler, prompt
enhancer, titles. That is now pluggable: set `AI_COMPAT_BASE_URL`, `AI_COMPAT_API_KEY`,
`AI_COMPAT_MODEL` (+ `AI_COMPAT_VISION_MODEL`) and Vilao becomes the fallback host; add
`AI_PROVIDER=compat` to make it the first choice with Gemini as the fallback (lib/ai/generate.ts).
No code change needed to switch.

**Where it might fit later:** image models, if they carry the ones we use (Nano Banana Pro,
Seedream) with an async/queue API — that would be a second `Provider` for the engine gateway and
the failover route in Phase 1. And its GPU cloud, for Phase 3 self-hosting.

**Questions to settle before sending customer content through it:**
1. **Upstream authorisation.** Are they an authorised reseller of each model owner's API
   (Anthropic, OpenAI, Google…), or pooling keys? Marketplaces priced far below list are often the
   latter, which breaches the owners' terms and puts our traffic at risk of sudden cut-off.
2. **Data terms.** A signed DPA; no training on our inputs/outputs by them *or* their upstreams;
   retention (ideally zero); which upstream each model id routes to; sub-processor list.
3. **Transfers.** Vietnam has no EU/UK adequacy decision: SCCs + UK addendum and a transfer impact
   assessment are needed for EU/UK users' data; also their position under Vietnam's Personal Data
   Protection Law.
4. **Image models.** Which image models, what API shape (sync/async), output hosting and expiry,
   pricing per image, content filters.
5. **Reliability & exit.** SLA, rate limits, status page, invoice billing (no prepaid balance that
   stops us cold), and no lock-in.

Verdict: a reasonable **fallback host for text/vision AI** once 1–2 are answered in writing; a
candidate for images and GPUs only after 4. Score it on the table below like anyone else.

## 5. Choosing a partner (any aggregator or GPU cloud)

Score each candidate on:

| Criterion | What good looks like |
|---|---|
| White-label | No provider branding or domains in outputs or URLs we'd have to expose; outputs retrievable server-side |
| Data terms | Signed DPA; no training on our inputs/outputs; retention of inputs/outputs ≤ 30 days or configurable to zero; sub-processor list |
| Regions | EU/UK processing available; SCCs in place |
| Reliability | Published SLA (≥ 99.5%), status page, queue-time guarantees, sensible rate limits |
| Pricing | Per-image pricing that's stable, volume tiers, no minimums; billing alerts; no "exhausted balance" hard stops (invoice billing) |
| Coverage | The models we use (or credible equivalents), versioned endpoints, advance notice of deprecations |
| Exit | Standard APIs, no lock-in on trained weights (we can download them), no exclusivity |
| Security | SOC 2 / ISO 27001, key scoping and rotation, IP allowlisting |

A partner that fails *white-label*, *data terms* or *exit* is not worth integrating, whatever the price.
