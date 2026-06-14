# Deploy Guide — Vercel Hobby + Supabase Free

Follow these steps in order. The app is free to run until fal.ai model calls are made.

---

## 1. Supabase setup

1. Create a project at [supabase.com](https://supabase.com) (free tier).
2. Go to **SQL Editor** and run both migration files in order:
   - `supabase/migrations/0001_init.sql`
   - `supabase/migrations/0002_rls.sql`
3. Go to **Storage → Buckets → New bucket**. Name it exactly `renders`, set it to **Private**.
4. Go to **Authentication → URL Configuration** (this controls the magic-link PKCE flow):
   - **Site URL**: `https://your-app.vercel.app` — the canonical production origin.
   - **Redirect URLs** — add **every** origin the app is opened from, each as a wildcard:
     - `https://your-app.vercel.app/**` (production)
     - `http://localhost:3000/**` (local dev)
     - any other custom domain / Vercel alias you actually use

   > **Why this matters (PKCE).** The magic link's code verifier is stored in a cookie
   > on the origin that requested the link. Supabase only redirects back to origins in
   > the Redirect URLs allowlist; if the landing origin isn't listed, it falls back to
   > the Site URL — a *different* origin where that cookie doesn't exist — and the
   > callback fails with **"PKCE code verifier not found in storage"** even in the same
   > browser. List localhost AND prod so the origin always matches.

---

## 2. fal.ai setup

1. Sign up at [fal.ai](https://fal.ai) and create an API key in the dashboard.
2. Keep this key — it goes into Vercel as a server-only secret (never public).

---

## 3. Google Gemini setup (QC grader)

1. Get a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).
2. Keep this key — server-only secret.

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
| `FAL_KEY` | Your fal.ai API key | **Server-only** |
| `GEMINI_API_KEY` | Your Google Gemini API key | **Server-only** |
| `NEXT_PUBLIC_APP_URL` | `https://your-app.vercel.app` | Public |
| `RENDERS_BUCKET` | `renders` | Server-only |
| `RATE_LIMIT_PER_MIN` | `10` | Server-only |
| `MAX_RESOLUTION` | `draft` | Server-only |

> **Critical**: `SUPABASE_SERVICE_ROLE_KEY`, `FAL_KEY`, and `GEMINI_API_KEY` must NOT be prefixed with `NEXT_PUBLIC_`. They must never reach the browser.

5. Under **Settings → Functions → Region**, pick the region closest to your users (e.g. `iad1` for US East, `cdg1` for Europe).
6. Click **Deploy**.

---

## 5. Post-deploy checks

After the first deploy succeeds:

- [ ] Visit `https://your-app.vercel.app/login` — magic-link login form loads
- [ ] Send a magic link to your email — click it — lands on `/dashboard`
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
| New/better fal model | Add adapter in `lib/engine/adapters.ts` only (see CC-R) |
| Teams / clients | Activate `org_id` RLS (see CC-11) |
