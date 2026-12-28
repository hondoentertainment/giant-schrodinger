# Deployment Guide

**Last updated:** July 14, 2026

This repo deploys the live game on **Vercel**. GitHub Pages only serves a redirect to that URL. Product/launch status: [PRD.md](PRD.md) · [PRODUCTION_TEST_REPORT.md](PRODUCTION_TEST_REPORT.md).

## Current deployment assets in the repo

- Vercel config: `vercel.json` (primary prod: https://giant-schrodinger.vercel.app)
- GitHub Pages redirect workflow: `.github/workflows/deploy.yml` (static files in `pages-redirect/`)
- Pull-request and main CI: `.github/workflows/ci.yml`
- Vite config with host-aware base path: `vite.config.js`

## Option A: Vercel (recommended for SPA routing)

Primary production alias: https://giant-schrodinger.vercel.app

```bash
vercel
vercel --prod
```

See [SETUP_BACKEND.md](SETUP_BACKEND.md) for Supabase + edge secrets, and [PRODUCTION_REHEARSAL.md](PRODUCTION_REHEARSAL.md) for the launch gate.

## Option B: GitHub Pages (redirect only)

https://hondoentertainment.github.io/giant-schrodinger/ is retired as a playable build. The Pages workflow uploads `pages-redirect/`, which uses a canonical link, meta refresh, and a JavaScript redirect (query string and hash preserved) to https://giant-schrodinger.vercel.app.

The workflow runs when `pages-redirect/` or `.github/workflows/deploy.yml` change on `main`, and on `workflow_dispatch`. It does not run on every product push.

If Pages still serves an old app build after merge, republish with **Actions → Redirect GitHub Pages to Vercel → Run workflow**. To take Pages down entirely: **Settings → Pages → unpublish** (or set Source to None).

## Local preflight before shipping

Run these locally before pushing:

```bash
npm run verify:release
npm run preview
npm run rehearsal:preflight:fast   # env + Supabase RPC probe (uses .env.local)
```

Before a production deploy with live services:

```bash
npm run rehearsal:preflight        # includes full verify:release
npm run smoke:production
PRODUCTION_URL=https://your-site npm run test:e2e:rehearsal
```

Preview default URL:

- `http://localhost:4173/`

Playwright release verification starts its own strict preview server on `http://localhost:4174/` by default so it cannot accidentally reuse another local app on Vite's default port. Override with `PLAYWRIGHT_PORT` when needed, or set `PLAYWRIGHT_BASE_URL` to test an already-hosted environment.

Local Vite and Playwright still use the `/giant-schrodinger/` base path. When built on Vercel, `vite.config.js` detects `VERCEL` and uses `/` so the production alias works at the domain root.

To smoke-test the Vercel production URL after deploy:

```bash
npm run smoke:production
```

Override the target with `PRODUCTION_URL` when needed.

## Production-readiness checks

### Functional checks

- Landing/lobby loads without console errors
- Solo round can be completed end to end
- Reveal screen shows score and/or fallback output correctly
- Share-for-judging link can be generated
- Multiplayer room creation/join works if Supabase is configured

### Failure-state checks

- No Gemini key: House Judge scoring and curated image fallback still work
- No Supabase keys: solo play still works and multiplayer is clearly marked unavailable
- Broken/expired judging link shows a recoverable error state

### Build checks

- `npm run verify:release` passes
- No missing asset errors in preview

## Backend hardening for production

Before you rely on Supabase in production, apply `supabase/schema.sql`. The current production path expects:

- share and judgement writes to go through RPCs instead of open anonymous inserts
- multiplayer room/session writes to go through token-validated RPCs
- manual multiplayer scoring to persist votes and finalized results in backend state
- content reports to go through `report_content` / `list_content_reports` RPCs

Client-side Gemini scoring is disabled in production builds when Supabase is configured; use the `score-submission` edge function with `GEMINI_API_KEY` instead.

Vercel serves security headers (HSTS, CSP, frame denial) via `vercel.json`. Edge functions restrict CORS to `APP_URL` / `ALLOWED_ORIGINS`.

If the SQL migration has not been applied yet, the app can still fall back to older behavior, but that mode should be treated as compatibility-only rather than production-safe.

### Supabase Edge Function secrets

Set these in the Supabase dashboard (Project Settings → Edge Functions → Secrets) for live media lookup:

- `PEXELS_API_KEY` — powers `resolve-image` for semantic stock photos
- `GIPHY_API_KEY` — powers `resolve-meme` for GIF/meme lookup in Memes & Videos mode
- `GEMINI_API_KEY` — powers `score-submission` for server-side AI scoring

Deploy edge functions after adding secrets:

```bash
supabase functions deploy resolve-image
supabase functions deploy resolve-meme
supabase functions deploy score-submission
```

Without these keys, the app falls back to curated Unsplash/Picsum assets and House Judge scoring.

## Observability

The app emits structured telemetry through:

- `window.__VWF_TELEMETRY__` as either an array or function sink
- the browser event `vwf:telemetry`

This keeps the frontend vendor-neutral while making it easy to plug in Sentry, PostHog, or another monitor later.

## Troubleshooting

### Old GitHub Pages URL still shows the game

- Confirm `.github/workflows/deploy.yml` published `pages-redirect/`
- Re-run **Redirect GitHub Pages to Vercel**
- Or unpublish Pages in repository Settings

### Workflow fails on tests

- Run `npm run test` locally first
- If E2E is failing, inspect Playwright configuration and environment assumptions

### Live app loads but multiplayer does not work

- Confirm `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are configured in deployment secrets
- Confirm Supabase tables and realtime policies are set up

## Release checklist

Use [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) as the canonical ship/no-ship checklist.
For a full launch rehearsal, use [PRODUCTION_REHEARSAL.md](PRODUCTION_REHEARSAL.md).
