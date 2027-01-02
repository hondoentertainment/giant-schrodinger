# Venn with Friends — Product Requirements Document

**Last updated:** September 26, 2026  
**Canonical companions:** [ROADMAP.md](ROADMAP.md) · [JUDGE_MODEL.md](JUDGE_MODEL.md) · [ARCHITECTURE.md](ARCHITECTURE.md) · [README.md](README.md)

---

### 1. Product Summary

Venn with Friends is a creative party game where players are shown two media prompts and write one phrase that connects them. The connection appears in a Venn diagram intersection and is scored by AI, self-judgement, a friend via share link, or room voting in multiplayer.

The product already supports:

- solo sessions with themed prompt pools and session modifiers
- image, video, audio, meme, and mixed media modes
- AI scoring and fusion-image generation with graceful fallbacks
- asynchronous friend judging via shareable links
- Supabase-backed realtime multiplayer with authoritative room voting
- persistent progression, unlocks, streaks, gallery history, and daily challenge

**Differentiation:** a simple prompt game that behaves like a replayable creative system — not a one-shot novelty demo.

Repo name / GitHub Pages base path: `giant-schrodinger`. Product name in UI and docs: **Venn with Friends**.

---

### 2. Current State Review

#### 2.1 Feature status registry

| Feature | Status | Keys required | Notes |
|---|---|---|---|
| Solo sessions (3/5/7 rounds) | **Shipped** | None | Core local loop |
| Session arcs (Speed, Double-or-Nothing, Final Showdown) | **Shipped** | None | |
| Daily challenge | **Shipped** | None | Local completion tracking |
| AI judge (Gemini) | **Shipped + fallback** | Gemini (or server edge) | Mock scoring without key |
| Manual (self) judge | **Shipped** | None | `judgeMode: human` |
| Friend judge (share link) | **Shipped** | Supabase for durable persistence | Local fallback without backend |
| Fusion images | **Shipped + fallback** | Gemini | Curated art without key |
| Gallery (personal history) | **Shipped** | None (optional Supabase enrich) | Filters: judged, highlights, media type |
| Unlocks / streaks / achievements | **Shipped** | None | localStorage-first |
| Realtime multiplayer rooms | **Shipped, needs hosted proof** | Supabase + schema RPCs | Create/join, phases, reconnect |
| Room vote scoring | **Shipped, needs hosted proof** | Supabase RPCs | `cast_room_vote` / `finalize_room_votes` |
| Spectator mode | **Shipped** | Supabase | Watch the Game on live lobby; optional `?join=CODE&watch=1` |
| Content report / moderation dashboard | **Shipped** | Supabase for reports | Lightweight safety, not a UGC marketplace |
| Theme builder | **Shipped** | None | Share themes via URL hash |
| Same room, one phone | **Shipped** | None | 2-8 players, secret votes, a House decoy line per pair (`src/data/houseLines.js`) |
| PWA / offline page | **Shipped** | None | SW v2 |
| i18n (EN / ES) | **Shipped** | None | |
| Ranked / Elo | **Cloud for signed-in players** | Supabase Auth + migration | Guests stay device-only. Personal rating, not a public ladder |
| Shop / battle pass | **Cloud inventory; Stripe optional** | Stripe keys for real checkout | Without keys: browsable, purchases unavailable. Coin spending still local/synced as inventory |
| Tournaments | **Cloud for signed-in players** | Supabase Auth | The player's brackets, not a global field |
| Async chains | **Local preview** | None | |
| AI Battle / AI Settings | **Local preview** | Optional Gemini | |
| Leaderboard | **Local** | None | localStorage daily/weekly, not global |
| Discord bot | **Optional integration** | Discord + Supabase edge | See [DISCORD_BOT.md](DISCORD_BOT.md) |
| Party Mode service | **Not user-facing** | — | `partyMode.js` has tests only; no lobby route |
| Community / public gallery | **Not shipped** | — | Gallery is personal history only |
| Cloud accounts / cross-device sync | **In progress (Phase 9)** | Supabase Auth | Optional. Guests play without signing in. Migrations `20260926000017_cloud_player_progress.sql` and `20260926000018_align_schema_snapshot.sql` |
| Native mobile apps | **Deferred** | — | See [MOBILE_DEPLOYMENT.md](MOBILE_DEPLOYMENT.md) |

#### 2.2 Environment-dependent behavior

| Without keys | With Gemini | With Supabase |
|---|---|---|
| Full solo loop, House Judge scoring, curated fusion art, local gallery, guest Labs | Live AI scores + generated fusion images | Realtime rooms, durable friend judgements, room voting, content reports, optional account sync |
| Multiplayer unavailable | Same as left + better solo AI | Optional server-side scoring via edge function |

#### 2.3 Strengths

- Solo loop is productized (coaching, arcs, daily challenge, reveal/share CTAs)
- Graceful fallbacks when AI or backend are absent
- Clear judge-mode model documented in [JUDGE_MODEL.md](JUDGE_MODEL.md)
- Strong automated coverage: **732+ unit tests** + Playwright E2E (desktop + hosted rehearsal)
- Launch automation (`verify:release`, `launch:gate`, hosted rehearsal scripts)

#### 2.4 Gaps (as of August 19, 2026)

- Soft-launch gate is **cleared** — see [PRODUCTION_TEST_REPORT.md](PRODUCTION_TEST_REPORT.md)
- Observability still needs real keys: `VITE_SENTRY_DSN` / `VITE_POSTHOG_KEY` on Vercel (code already wired)
- Media richness still needs edge secrets: `PEXELS_API_KEY` / `GIPHY_API_KEY`
- Signed-in Labs sync after the owner applies the Phase 9 migration. Until then, sync fails open and the device copy remains
- Stripe stays disabled until publishable, secret, and webhook keys are set. Apple IAP is still required for App Store purchases
- Party Mode UI and public community gallery remain non-goals
- Custom domain skipped; canonical prod is `https://giant-schrodinger.vercel.app`

#### 2.5 Verification snapshot

- Hosted rehearsal cleared **July 15, 2026** (two-browser multiplayer + friend judge)
- Local validation + launch gate scripts: `npm run verify:release`, `npm run launch:gate`, `npm run test:e2e:hosted`
- Remaining work is post-launch polish (observability dashboards, richer stock media), not product blockers

---

### 3. Product Vision

Build Venn with Friends into a replayable social creativity game that is:

- instantly playable solo
- naturally shareable with friends
- reliable enough for live multiplayer sessions
- sticky enough to support daily return behavior

---

### 4. Users

#### Primary

- Friends looking for a quick party-style creativity game
- Solo players who enjoy wordplay, absurd humor, and prompt games
- Small groups playing remotely over chat, text, or voice

#### Secondary

- Creators who want funny shareable screenshots
- Streamers or hosts looking for lightweight audience-participation prompts (spectator mode supports this)

---

### 5. Product Goals

1. **Excellent solo loop** — profile → rounds → reveal → summary without any backend
2. **Sharing as growth** — every strong round invites judgement or a future session
3. **Dependable multiplayer** — authoritative room voting, reconnect, shared standings
4. **Retention** — daily challenge, unlocks, streaks, gallery, weekly events

---

### 6. Non-Goals for the Near Term

- Apple IAP and App Store submission (web Stripe does not cover TestFlight)
- Large-scale public matchmaking or a global ladder
- UGC marketplaces or heavy community feeds
- Shipping Party Mode or community gallery UI until explicitly scoped

**Clarification:** Lightweight content reporting and a moderation dashboard *are* in scope for safety (shipped). That is not the same as a community marketplace.

---

### 7. Core Experience Requirements

#### Solo

- Complete a full session with no external setup
- Fast, clear prompt presentation across media modes
- Scoring understandable for AI or manual
- Results worth saving or sharing

#### Friend judging

- Share a round in one action
- Friend opens link and judges with minimal friction
- Feedback flows into gallery/history when backend is available

#### Multiplayer

- Fast create/join with legible room codes
- Same prompt set for all players each round
- Synchronized submit → reveal → score → next round
- Trusted final standings via authoritative RPCs
- Spectator join without breaking player flow

---

### 8. Next Steps Recommendation

#### Right now

1. Add `VITE_POSTHOG_KEY` + `VITE_SENTRY_DSN` on Vercel (and GitHub secrets) — keys required
2. Add `PEXELS_API_KEY` / `GIPHY_API_KEY` as Supabase edge secrets — keys required
3. Spectator SQL, named watchers, and host-voice `score-submission` are live on hosted Supabase
4. First-session onboarding, Friend Judge play-this-pair, daily share card, and live Watch the Game are shipped
5. World-class loop: 180+ curated pairs, first session is today's pair only, host-voice rewrites, daily stamps, trophy gallery

#### Near term (2–6 weeks)

- Read PostHog funnels once keys land (`first_round_complete`, `high_score_share_prompt_shown`, `friend_judge_share_created`)
- Keep gallery useful as personal archive + judged-round context
- Keep guest Labs labeled device-only. Signed-in ranked, shop, and tournaments are account data, not a public ladder

#### Medium term (1–3 months)

- Apply Phase 9 migrations `20260926000017` and `20260926000018` (or `schema.sql` on a new project), Auth providers, and the Stripe webhook on the hosted project
- Community features only if they reinforce the core share loop (Phase 10)

---

### 9. Ten-Phase Feature Roadmap

Status legend: **Done** · **In progress** · **Next** · **Later**

| Phase | Name | Status | Summary |
|---|---|---|---|
| 1 | Stabilization & Truthfulness | **Done** | Green suite, null-safe Gemini fallback, feature matrix in README |
| 2 | Production Readiness | **Complete** | Supabase live, Vercel env wired, two-browser rehearsal passed |
| 3 | Social Scoring Foundation | **Mostly done** | Judge model decided; friend + room vote persistence verified live |
| 4 | Multiplayer Authority | **Complete** | RPCs live; create/join/vote/finalize verified on production |
| 5 | Share Loop Optimization | **Done** | Eager judge links, gallery share cards, richer og-tags |
| 6 | Gallery & Identity | **Done** | Filters, friend chips, lobby profile + next-unlock |
| 7 | Retention Systems | **Done** | Daily share, streak-at-risk, session best-line invite |
| 8 | Content Expansion | **Shipped enough** | Seasonal theme/pack rotation + weekly recap; Pexels/Giphy optional |
| 9 | Accounts & Cloud Persistence | **Later** | Optional sign-in, cross-device sync |
| 10 | Platform & Community | **Partial / Later** | Spectator + moderation shipped; public gallery deferred |

Detailed implementation notes: [ROADMAP.md](ROADMAP.md).

---

### 10. Priority Feature Decisions

#### Must (now)

- Keep `verify:release` / `launch:gate` green
- Keep docs honest (shipped vs local-preview vs requires Supabase)
- Soft-launch messaging: local-preview modes stay labeled

#### Should (after launch proof)

- Enable PostHog / Sentry / Pexels / Giphy with real project keys
- Decide fate of ranked / shop / tournaments (cloud vs stay local)
- Optional Discord bot go-live (`DISCORD_PUBLIC_KEY` + interactions URL)

#### Deprioritize

- Net-new modes unrelated to the connection mechanic
- Monetization
- Heavy account infrastructure
- Community marketplace / public trending gallery

---

### 11. Success Metrics

| Category | Signals |
|---|---|
| Activation | Profile created; first round completed; first 3-round session completed |
| Engagement | Rounds/session; reveal/summary view rate; share-for-judging rate |
| Social | Room create → start conversion; invite rate; shared links with ≥1 judgement |
| Retention | Daily challenge completion; streak continuation; returning users with >1 gallery entry |

Instrument via existing telemetry bridge (`vwf:telemetry` / optional PostHog + Sentry).

---

### 12. Recommended Immediate Backlog

| # | Item | Status |
|---|---|---|
| 1 | Fix `scoreSubmission()` null-asset fallback | **Done** |
| 2 | Stabilize `ErrorBoundary` tests | **Done** |
| 3 | Backend multiplayer voting RPCs | **Done (code)** — verify live |
| 4 | Feature/status matrix in README | **Done** — keep in sync |
| 5 | Hosted end-to-end rehearsal | **Done** — launch gate + two-browser multiplayer + friend-judge passed on production |
| 6 | Canonical AI / manual / friend / room_vote model | **Done** — see JUDGE_MODEL.md |
| 7 | Align all docs with this PRD (remove Party Mode / community gallery claims) | **Done** (July 14, 2026) |
| 8 | Rotate/fix Gemini key on Vercel if `API_KEY_INVALID` | **Done / mitigated** — live AI path exercised in friend-judge rehearsal |
| 9 | Accounts, cloud Labs, web Stripe | **In this PR** — optional sign-in, cloud-wins sync, Checkout + webhook. Owner migration and keys still required |

---

### 13. Open Questions

#### Resolved (see JUDGE_MODEL.md)

- Manual vs friend judge → **separate modes**
- Multiplayer default → **room vote** when scoring mode is human; AI optional for casual rooms
- AI trust → **optional for solo**, not the multiplayer default
- Gallery always records `judgeMode`

#### Still open

- Long-term identity: party game vs daily creativity app vs shareable social prompt toy?
- Ranked, shop, and tournaments graduate for signed-in players (account data, not a public ladder). Async chains and AI labs stay device-only.
- When (if ever) to ship a public/community gallery without diluting the lightweight core?

---

### 14. Tech Stack (reference)

| Layer | Choice |
|---|---|
| Client | React 18, Vite, Tailwind CSS, Lucide |
| State | `GameContext` (solo/profile), `AccountContext` (optional auth + sync), `RoomContext` (multiplayer) |
| Backend | Supabase (Realtime, Postgres RPCs, Storage, Edge Functions) |
| AI | Google Gemini (`score-submission` edge preferred in prod; client fallback gated) |
| Media | Pexels / Giphy via edge functions; Picsum / curated fallbacks |
| Hosting | Vercel (primary prod) + GitHub Pages (base `/giant-schrodinger/`) |
| Tests | Vitest + Testing Library; Playwright E2E |
| Optional | Discord bot, Sentry, PostHog, PWA |

Full diagram: [ARCHITECTURE.md](ARCHITECTURE.md).

---

### 15. Product Recommendation

The highest-leverage path is still not adding more modes. It is proving and polishing what exists:

1. Finish the hosted Supabase rehearsal
2. Keep social scoring and multiplayer authority trustworthy in production
3. Sharpen retention loops already in the app
4. Treat ranked/shop/tournaments as experiments until cloud sync is intentional

There is enough product here for a real launch candidate once credentials, edge deploy, and two-browser truthfulness catch up with the code.
