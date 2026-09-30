# Deploy Guide — Vercel Hobby + Supabase Free

Follow these steps in order. The app is free to run until fal.ai model calls are made.

---

## 1. Supabase setup

1. Create a project at [supabase.com](https://supabase.com) (free tier).
2. Go to **SQL Editor** and run every file in `supabase/migrations/` in order (0001 → latest).
   All are idempotent. Test them first on a scratch Postgres with `scripts/test-migrations.sh`.

   > **Production status (30 Sept 2026):** everything through 0035 is applied.
   > **0036_credits is pending**: credits and plans (docs/ACCOUNTS_AND_USAGE.md §4.2). Either order
   > is safe: older code keeps using spend_reserve's daily dollar rule, and the credits code falls
   > back to it until the credit functions exist. Apply it with the deploy that ships credits, then
   > check Hub → Limits shows credits, refill period and price per plan. (It also reseeds the
   > trial's included tool runs to 0 and refreshes the stock plan descriptions.)
   >
   > **Before the first training export:** accounts created before the Improve Cerion notice
   > shipped are on by default but never saw it. Tell them (the Terms promise notice of material
   > changes), or exclude them in Hub → Training data, before exporting.
3. Go to **Storage → Buckets → New bucket**. Name it exactly `renders`, set it to **Private**.
4. Go to **Authentication → URL Configuration** (this controls the magic-link PKCE flow):
   - **Site URL**: `https://architect-loop.vercel.app` — the **product** origin only.
   - **Redirect URLs** — add **every** origin the app is opened from, each as a wildcard:
     - `https://architect-loop.vercel.app/**` (production)
     - `http://localhost:3000/**` (local dev)
     - any other custom domain / Vercel preview alias you actually use

   > **Do NOT set Site URL to cerion-hub.** cerion-hub shares this Supabase project for
   > operator CRUD (waitlist/users) but uses its own password gate — it is not a sign-in
   > destination for product users. If Site URL points at cerion-hub, magic links land on
   > `/lock` instead of `/dashboard`. Run `scripts/fix-auth-redirects.mjs` if misconfigured.

   > **Why this matters (PKCE).** The magic link's code verifier is stored in a cookie
   > on the origin that requested the link. Supabase only redirects back to origins in
   > the Redirect URLs allowlist; if the landing origin isn't listed, it falls back to
   > the Site URL — a *different* origin where that cookie doesn't exist — and the
   > callback fails with **"PKCE code verifier not found in storage"** even in the same
   > browser. List localhost AND prod so the origin always matches.

5. **Production auth email (custom SMTP)** — *do this before any demo.* Supabase's
   built-in email sender is for testing only and is hard-capped at **2 magic links per
   hour**; past that, sign-in returns `429 over_email_send_rate_limit` and the login
   simply stops working mid-demo. A custom SMTP provider removes that cap and sends from
   your own domain. **This is dashboard configuration only — no app code or env changes;
   the SMTP credentials live in Supabase, never in the app.**

   **a. Pick a provider and get SMTP credentials** (any standard SMTP works):

   | Provider | SMTP host | Port | Username | Password | Free tier |
   |---|---|---|---|---|---|
   | **Resend** (recommended) | `smtp.resend.com` | `465` | `resend` | your Resend API key | 3,000/mo, 100/day |
   | AWS SES | `email-smtp.<region>.amazonaws.com` | `587` | SES SMTP user | SES SMTP password | 3,000/mo (in sandbox: verified recipients only) |
   | SendGrid | `smtp.sendgrid.net` | `587` | `apikey` | your SendGrid API key | 100/day |
   | Postmark | `smtp.postmarkapp.com` | `587` | server API token | same token | 100/mo |

   **b. Verify your sender domain** (required — unverified senders are rejected or land in
   spam). Using Resend as the example:
   1. Provider dashboard → **Domains → Add Domain** → `yourdomain.com`.
   2. Add the DNS records it shows to your DNS host (TTL can stay default):
      - **SPF** (`TXT` on the sending subdomain, e.g. `send`): `v=spf1 include:amazonses.com ~all`
      - **DKIM** (`TXT`, e.g. `resend._domainkey`): the long key the provider gives you
      - **MX** on the sending subdomain (Resend/SES bounce handling): as provided
      - **DMARC** (`TXT` on `_dmarc`, recommended): `v=DMARC1; p=none;`
   3. Wait for the provider to show the domain **Verified** (usually minutes; DNS can take longer).

   **c. Enable it in Supabase** → **Authentication → Emails → SMTP Settings** →
   toggle **Enable Custom SMTP** and fill:
   - **Sender email**: `noreply@yourdomain.com` (must be on the verified domain)
   - **Sender name**: `Architect Loop`
   - **Host / Port / Username / Password**: from the table above
   - Save. Send yourself a test magic link and confirm it arrives **from your domain**.

6. **Authentication → Rate Limits** — once custom SMTP is enabled, raise the email cap
   (the built-in 2/hour ceiling no longer applies). Values set for this project:

   | Setting | Built-in default | Set to | Why |
   |---|---|---|---|
   | **Rate limit for sending emails** | 2 / hour | **30 / hour** | Survives a demo with retries/multiple testers; stays well under provider limits |
   | Token verifications (per 5 min) | 30 | 30 (unchanged) | Default is fine |
   | Sign-ups & sign-ins (per 5 min) | 30 | 30 (unchanged) | Default is fine |

   > The **Rate limit for sending emails** field only takes effect with custom SMTP
   > configured — leaving the built-in sender in place keeps the hard 2/hour cap no matter
   > what you type here.

7. **Authentication → Attack Protection** → enable **leaked password protection** (rejects
   passwords found in known breaches; paid plans). It's the one open item on the database
   security advisor; the rest it lists are intentional (service-role-only tables, and the RLS
   helper functions policies need).

---

## 2. fal.ai setup

1. Sign up at [fal.ai](https://fal.ai) and create an API key in the dashboard.
2. Keep this key — it goes into Vercel as a server-only secret (never public).

---

## 3. Google Gemini setup (QC grader)

1. Get a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).
2. Keep this key — server-only secret.

---

## 3a. Cloudflare R2 storage (renders, thumbnails, uploads, avatars)

All image objects live in R2 and are served from a **public, CDN-cached** domain. This is the
egress fix: signed Supabase URLs were uncacheable (a unique token per request = a cache miss and
full origin egress on every view); public R2 + CDN serves repeat views from cache at **$0 egress**.

**One-time Cloudflare setup (dashboard):**
1. R2 → **Create bucket** (e.g. `renders`). Set `R2_BUCKET` to its name.
2. R2 → **Manage API tokens** → create a token with **Object Read & Write** on that bucket.
   Put the values in Vercel as `R2_ACCESS_KEY_ID` + `R2_SECRET_ACCESS_KEY` (server-only).
   `R2_ACCOUNT_ID` is your account id (the S3 endpoint is derived from it).
3. Make the bucket **publicly readable + CDN-cached**: either enable the managed **r2.dev** domain
   (fine to start) or connect a **custom domain** (recommended; e.g. `cdn.yourdomain.com`).
   Set `NEXT_PUBLIC_R2_PUBLIC_BASE_URL` to that URL (no trailing slash).
4. **CORS** (required for browser direct-uploads): R2 → bucket → Settings → CORS, allow your app
   origin(s) for method **PUT** and header `content-type`:
   ```json
   [{ "AllowedOrigins": ["https://your-app.vercel.app", "http://localhost:3000"],
      "AllowedMethods": ["PUT"], "AllowedHeaders": ["content-type"], "MaxAgeSeconds": 3600 }]
   ```

**Migrate existing objects (run once, before pointing prod at R2):**
```bash
npx tsx scripts/migrate-storage-to-r2.ts --dry-run   # preview
npx tsx scripts/migrate-storage-to-r2.ts             # copy Supabase → R2 + regenerate thumbs
```
The script preserves object keys, so `image_url`/`source_image_url`/`avatar_url` need no rewrite.
Verify on a preview deploy that grids, the viewer, uploads, and avatars all load before switching
production traffic. (Keep the Supabase bucket until you've confirmed — rollback is just reverting
`NEXT_PUBLIC_R2_PUBLIC_BASE_URL` and this branch.)

---

## 4. Vercel deploy

1. Push this repo to GitHub (already done).
2. Go to [vercel.com](https://vercel.com) → **New Project** → import the GitHub repo.
3. Framework: **Next.js** (auto-detected). Leave build settings as-is.
4. Under **Environment Variables**, add all of the following:

| Variable | Value | Visibility |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL | Public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Your Supabase anon/public key | Public |
| `SUPABASE_SERVICE_ROLE_KEY` | Your Supabase service_role key | **Server-only** |
| `FAL_KEY` | Your fal.ai API key (read only by `lib/engine/providers/fal.ts`) | **Server-only** |
| `ENGINE_JOB_SECRET` | Optional long random string; seals engine job tokens (derived from the service key if unset) | **Server-only** |
| `GEMINI_API_KEY` | Your Google Gemini API key | **Server-only** |
| `NEXT_PUBLIC_APP_URL` | `https://your-app.vercel.app` | Public |
| `RENDERS_BUCKET` | `renders` | Server-only |
| `RATE_LIMIT_PER_MIN` | `10` | Server-only |
| `MAX_RESOLUTION` | `draft` | Server-only |
| `CERION_LEGAL_ENTITY`, `CERION_LEGAL_ADDRESS`, `CERION_COMPANY_NUMBER`, `CERION_GOVERNING_LAW` | Company details shown on the legal pages | Server-only |
| `CERION_CONTACT_EMAIL`, `CERION_PRIVACY_EMAIL`, `CERION_SECURITY_EMAIL` | Optional **role** inboxes (never a personal address) | Server-only |
| `CRON_SECRET` | Long random string. Vercel Cron sends it; without it the nightly jobs (outputs purge, house-style training) answer 401 and never run | **Server-only** |
| `TURNSTILE_SECRET_KEY`, `CONTACT_WEBHOOK_URL` | Optional contact-form bot check and new-message ping | Server-only |

> **Critical**: `SUPABASE_SERVICE_ROLE_KEY`, `FAL_KEY`, `ENGINE_JOB_SECRET` and `GEMINI_API_KEY` must NOT be prefixed with `NEXT_PUBLIC_`. They must never reach the browser.

> **Storage purge**: render candidates land under `outputs/` in R2; every render a user keeps is
> copied to its own version key. `/api/cron/purge-outputs` runs nightly and deletes whatever under
> `outputs/` is older than 30 days, which is what the Privacy Policy promises. It needs
> `CRON_SECRET` (below). Optionally, add an R2 lifecycle rule on the `outputs/` prefix (30 days)
> as a second line; both can run together.

5. Under **Settings → Functions → Region**, pick the region closest to your users (e.g. `iad1` for US East, `cdg1` for Europe).
6. Click **Deploy**.

---

## 5. Post-deploy checks

After the first deploy succeeds:

- [ ] Visit `https://your-app.vercel.app/login` — magic-link login form loads
- [ ] Send a magic link to your email — it arrives **from your custom SMTP domain** (not `supabase.io`) — click it — lands on `/dashboard`
- [ ] Send **3+ magic links in a row** — none return `429 over_email_send_rate_limit` (confirms custom SMTP + raised email rate limit from §1.5–1.6)
- [ ] Create a project (upload an image) — lands on canvas
- [ ] Type feedback and hit **Generate** — images appear progressively
- [ ] Approve a version — timeline shows ✓
- [ ] Visit `https://your-app.vercel.app/api/ping` — returns `{"ok":true}`

---

## 6. Daily keep-alive cron

`vercel.json` already contains a cron that hits `/api/ping` every day at 08:00 UTC. This prevents Supabase free-tier projects from pausing after 7 days of inactivity. No action needed — Vercel Hobby supports one cron job.

---

## 7. Scale-up switches (flip when ready — no rewrite)

| When | What to change |
|---|---|
| Need real final renders | Set `MAX_RESOLUTION=final` in Vercel env |
| Rate-limit abuse | Swap `lib/ratelimit.ts` → Upstash Redis (see CC-8) |
| Storage full (~1 GB free) | Swap `lib/storage.ts` → S3/R2 (see CC-13) |
| New/better model | Add its spec in `lib/engine/models/registry.ts` and its route in `lib/engine/providers/catalog.ts` (see docs/ENGINE_AND_VENDORS.md) |
| Move a model to another host | Add a `Provider` in `lib/engine/providers/` and change that model's route — nothing else moves |
| Teams / clients | Activate `org_id` RLS (see CC-11) |
