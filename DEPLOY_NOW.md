# Deploy Venn with Friends

The live game is **https://giant-schrodinger.vercel.app**. Vercel deploys from `main`.

GitHub Pages at https://hondoentertainment.github.io/giant-schrodinger/ only redirects to that URL. Do not ship a playable build there.

## Production (Vercel)

1. Merge to `main` (owner review).
2. Confirm the Vercel production deployment for `giant-schrodinger`.
3. Smoke-test https://giant-schrodinger.vercel.app

See [DEPLOYMENT.md](DEPLOYMENT.md) for env vars, [SETUP_BACKEND.md](SETUP_BACKEND.md) for Supabase, and [PRODUCTION_REHEARSAL.md](PRODUCTION_REHEARSAL.md) for the launch gate.

## GitHub Pages redirect

After the redirect workflow lands on `main`:

1. Open **Actions → Redirect GitHub Pages to Vercel**.
2. Confirm it uploaded `pages-redirect/` (or run the workflow manually).
3. Visit https://hondoentertainment.github.io/giant-schrodinger/ and confirm it lands on Vercel, including `?join=` query strings.

If the old app is still served, use **Settings → Pages → unpublish**.

## Local preflight

```bash
npm run verify:release
```
