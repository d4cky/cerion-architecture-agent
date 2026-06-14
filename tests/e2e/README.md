# QA e2e suite

Automates the matrix in [02_TEST_CASES.md](../../02_TEST_CASES.md) against a deployed
instance (default `https://architect-loop.vercel.app`, override with `BASE_URL`).
Results map: [tests/QA_REPORT.md](../QA_REPORT.md).

## Layers

| File | Needs | Covers |
|---|---|---|
| `no-auth.spec.ts` | nothing | A3, A4, A6, J1, root redirect, login form, 404 |
| `bundle-secrets.spec.ts` | nothing | M3, M4 (served chunks: no service-role JWT / secret values) |
| `authenticated.spec.ts` | saved session | A1, B2, B4, B7–B9, C1, C3 (partial), C4, E1, M1, J2, J3, J5/H5, J7 — **no paid calls** |
| `live-gen.spec.ts` | saved session + `QA_LIVE_GEN=1` | D1, D4, C2, J6 — **one** Seedream generation, ~$0.03 |

## One-time session capture (magic-link login)

The app only supports passwordless magic-link auth, so the session is captured
manually **once** and reused (Playwright `storageState`):

```sh
npm run qa:session
```

1. A browser opens on the login page. Enter your email, submit.
2. Open the magic-link email and **paste the link into that same browser window**
   (clicking it in your mail client opens your default browser, which is the wrong one).
3. Once the dashboard loads, close the browser. The session is saved to
   `tests/e2e/.auth/storageState.json` (gitignored).

The `A1` test re-saves refreshed cookies on every run, so the session stays fresh
as long as the suite runs regularly. If authenticated tests start failing with
401/redirects, recapture with `npm run qa:session`.

## Running

```sh
npm run qa:e2e                      # everything runnable (auth specs self-skip without a session)
npx playwright test --project=no-auth   # CI-safe subset, no session needed
QA_LIVE_GEN=1 npm run qa:e2e        # adds the single paid Seedream generation (~$0.03)
npm run qa:all                      # unit tests + typecheck + lint + build + e2e
```

All projects/uploads created by the suite are named `qa-*` and are trashed +
permanently purged in `afterAll`, even on failure.
