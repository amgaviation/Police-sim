# Plan

Resume here. Each phase ends with a fresh-eyes review against `SPEC.md`, fixes, then a report to the owner.

## Phase 1: spec, threat model, scaffold, CI

- [x] SPEC, THREAT_MODEL, DECISIONS, PLAN
- [x] Monorepo with mobile, web, shared, supabase
- [x] Provider guard, money math, job state machine, with tests
- [x] Database denies by default, with tests
- [x] CI: typecheck, lint, tests, builds, database tests, secret scan, audit, static analysis
- [x] Phase review done: 15 findings
- [x] Findings fixed or settled in SPEC (J8 to J13, P12 to P15) and THREAT_MODEL (TM35 to TM44)

## Phase 2: design

- [x] Three directions shown; the owner picked The Block (D-012)
- [x] Tokens with contrast tests, core components, tab shell, home, post, and profile screens
- [x] Loading, empty, error, and offline components (`/dev/components`, development only)
- [x] Fresh-eyes review: 10 findings, all fixed except the sheet below
- [x] Native sheet and the `confirm` haptic, built with their first use in Phase 4
- [ ] Check on a real iPhone and Android phone: native tabs, headers, haptics, VoiceOver, TalkBack, 200% text

Preview in a browser with `?scale=2` for 200% text.

## Phase 3: schema, security, auth, catalog

- [x] Schema for people, workers, catalog, license rules, with RLS and two-user tests (S1)
- [x] Sign-in with an email code, phone verification, recent sign-in for contact changes (S4), in the database and the app
- [x] Apple and Google sign-in code. The buttons stay hidden until `APPLE_SIGN_IN` or `GOOGLE_SIGN_IN` is `on`
- [x] Catalog of 32 categories and 935 services with a validator (C1 to C5)
- [x] Search from everyday words, live on the home screen (CU1)
- [x] Text and email sender with a provider guard that tests the keys
- [x] Phase review: 17 findings. Fixed, except the four lines below
- [ ] Captcha on sign-in, and closing the account-exists hint (TM18, D-022). Phase 8
- [ ] Universal links before the Google button is switched on (TM38). Needs the real domain
- [ ] A screen for changing the account email. The server side is done and tested. Phase 6
- [ ] Hosted text code lifetime set to 600 seconds. Goes in `LAUNCH.md`; the database already refuses older ones
- [ ] Apple, Google, Twilio, and Resend checked with real accounts
- [ ] License rules: none exist yet, so every tier 3 service is blocked everywhere until a person approves rows (T2). Entering them needs the admin console, Phase 6

## Phase 4: core loop

- [x] "Something else" jobs held for a tier (C4, J8), a "not offered yet" answer when a search matches a switched-off category, and a screen for browsing by category
- [x] Database: jobs, offers, invites, instant booking, chat, reviews, blocking, history, time limits, with RLS and two-user tests (J1, J7 to J12, S2)
- [x] Address privacy, photo metadata removal, live updates (TM3 to TM7, TM35), tested over HTTP by `pnpm test:jobs`
- [x] App screens for all of the above, clicked through end to end by two people in browsers
- [ ] Video on a job (CU2). Moved to Phase 6, with the moderation it needs; metadata has to be removed on the server
- [ ] Arrival tracking on a map (CU6, TM43). Moved to Phase 7, with notifications. Needs the maps provider
- [x] Phase review: 20 findings, all fixed
- [ ] Rate limits on the lookups people can make without signing in (TM46). Phase 8

## Phase 5: payments

- [x] Cards, holds, captures, transfers, refunds, disputes, reversals, and the ledger on the server (P1 to P15), tested over HTTP by `pnpm test:payments`
- [x] Extras the customer approves, with their own hold (W3, J6), and stages for work over a day (P14)
- [x] Tips (P11), receipts, earnings, payouts setup, mile and expense records, spreadsheets (W4)
- [x] Pro membership: lower share, saved messages, months, customers, full history; purchase through the store on phones, a fake locally
- [x] App screens for all of the above, clicked through end to end in browsers, checked at 320 px wide and at double text size
- [ ] Staff screens for disputes and refunds. The server side is done; the console is Phase 6
- [ ] Links to the terms and privacy policy on the Pro screen, which the stores require. Phase 6, with the legal pages
- [ ] A real sheet, card, Apple Pay, Google Pay, and store purchase on phones. Needs the owner's test accounts and a development build
- [x] Phase review: 17 findings, all fixed, with a test for each fix in the money rules
- [ ] Pause Stripe's own payouts, not only our transfers, after a worker's bank details change (TM12). Phase 6

## Phase 6: verification, safety, moderation, admin

- [ ] Tiers, licenses, background checks (T1 to T3)
- [ ] Safety tools (T5), admin console (A1 to A4)
- [ ] Account deletion, data export (S6), legal drafts (T7)

## Phase 7: modes and retention

- [ ] Now, recurring, conditional; saved profiles; notifications; favorites; referrals

## Phase 8: hardening

- [ ] Security, performance, accessibility, offline, load test with 100,000 jobs

## Phase 9: release

- [ ] Icons, screenshots, listings, privacy labels, data safety, review notes, build config, runbook, `LAUNCH.md` (includes the GitHub rule that makes every CI job required)
