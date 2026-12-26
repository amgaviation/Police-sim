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
- [x] Captcha on sign-in (TM18, D-059), built in Phase 8
- [ ] Universal links before the Google button is switched on (TM38). Needs the real domain
- [x] A screen for changing the account email
- [x] Hosted text code lifetime set to 600 seconds: step 3 of `LAUNCH.md`. The database already refuses older ones
- [ ] Apple, Google, Twilio, and Resend checked with real accounts
- [ ] License rules: none exist yet, so every tier 3 service is blocked everywhere until a person approves rows (T2). Entering them needs the admin console, Phase 6

## Phase 4: core loop

- [x] "Something else" jobs held for a tier (C4, J8), a "not offered yet" answer when a search matches a switched-off category, and a screen for browsing by category
- [x] Database: jobs, offers, invites, instant booking, chat, reviews, blocking, history, time limits, with RLS and two-user tests (J1, J7 to J12, S2)
- [x] Address privacy, photo metadata removal, live updates (TM3 to TM7, TM35), tested over HTTP by `pnpm test:jobs`
- [x] App screens for all of the above, clicked through end to end by two people in browsers
- [x] Video on a job (CU2), built in Phase 6 with the moderation it needs
- [x] Arrival tracking on a map (CU6, TM43), built in Phase 7
- [x] Phase review: 20 findings, all fixed
- [x] Rate limits on the lookups people can make without signing in (TM46), built in Phase 8

## Phase 5: payments

- [x] Cards, holds, captures, transfers, refunds, disputes, reversals, and the ledger on the server (P1 to P15), tested over HTTP by `pnpm test:payments`
- [x] Extras the customer approves, with their own hold (W3, J6), and stages for work over a day (P14)
- [x] Tips (P11), receipts, earnings, payouts setup, mile and expense records, spreadsheets (W4)
- [x] Pro membership: lower share, saved messages, months, customers, full history; purchase through the store on phones, a fake locally
- [x] App screens for all of the above, clicked through end to end in browsers, checked at 320 px wide and at double text size
- [x] Staff screens for disputes and refunds, in the Phase 6 console
- [x] Links to the terms and privacy policy on the Pro screen, which the stores require
- [ ] A real sheet, card, Apple Pay, Google Pay, and store purchase on phones. Needs the owner's test accounts and a development build
- [x] Phase review: 17 findings, all fixed, with a test for each fix in the money rules
- [x] Stripe's own payouts pause with our transfers after a worker's bank details change (TM12)

## Phase 6: verification, safety, moderation, admin

- [x] ID and background checks on the providers' own pages, licenses, expiry, and random selfie checks (T1 to T3, TM25, TM37), behind fakes
- [x] Pictures, posts, and messages checked before others see them; reports; trip sharing; 911 (T5, T6, TM15 to TM17)
- [x] Short videos: hidden data removed on the server, stills checked, first ones watched by a person (CU2)
- [x] Admin console at `/admin`: email code plus authenticator, roles, and every staff function (A1 to A4, TM22, TM23, TM29), tested over HTTP by `pnpm test:staff`
- [x] Account deletion in the app and at `/delete-account`, data export, and removal at every provider (S6, TM32)
- [x] Terms, privacy policy, worker agreement, and cancellation policy, each marked "requires attorney review" (T7). Fees and times in them come from the settings
- [ ] A person enters and approves the first license rules in the console. Until then licensed work is blocked everywhere
- [ ] ID checks, background checks, picture checks, and device checks with real accounts. Recording a video, its stills, and playing it on real phones
- [x] Phase review by two fresh reviewers: what they confirmed is fixed, with a database test for each rule that changed

## Phase 7: modes and retention

- [x] Jobs for right now, repeating plans, and weather plans (CU3, J4, J5), tested over HTTP by `pnpm test:plans`
- [x] One person for every visit, who agrees first, with others to step in if the customer wants that
- [x] Saved homes, vehicles, and pets that answer a post's questions (CU4)
- [x] A list of updates in the app, notifications on phones, email when a phone can't be reached, and choices about each (W2)
- [x] People saved for next time, and people who worked for you before, on the first screen (CU5)
- [x] Invite codes and links, with rewards off until the owner sets an amount (CU7, TM42)
- [x] Watching a worker arrive (CU6, TM43)
- [x] Phase review: 22 findings on the server and 22 in the app, some of them the same, all fixed
- [ ] On real phones: notifications, location while the app is in the background, Apple's and Google's maps
- [ ] Real weather, address lookup, and Expo push. Needs the owner's contact line for the weather service and an Expo project

## Phase 8: hardening

- [x] Load test with 100,000 jobs (X8), `pnpm test:load`. It found two console pages that timed out, alerts that blocked posting, and slow lookups, all fixed
- [x] 20 workers taking one job at once, five runs over one storm, and a plan across a clock change
- [x] A check that a person is asking before a code is sent (TM18). Works with Cloudflare's test keys on the website
- [x] Rate limits on lookups without signing in (TM46)
- [x] Sign in with Apple is revoked when an account is erased. The button stays off until the owner's key is set
- [x] Videos are sent from disk, so a long one never fills a phone's memory
- [x] Jobs, plans, messages, and places open with no signal, encrypted on the phone (TM51)
- [x] Automated accessibility checks on 34 screens, light and dark, and labels fixed where they said less than the screen
- [x] The app's code is 28% smaller, and long lists draw a few rows at a time
- [ ] On real phones: Turnstile in the app, the encrypted store, sending a video from disk, VoiceOver and TalkBack, startup time
- [x] Phase review: 18 findings in the app and 10 on the server, all fixed. The worst was a way to plant a password on an address before its owner joined

## Phase 9: release

- [x] Icons (light, dark, tinted, Android's layers), splash, favicon
- [x] Store listings, privacy answers, foreground-service answers, reviewer notes, and pictures from the browser version, in `store/`
- [x] Reviewer sign-in with fixed codes, off unless the owner sets it, tested against the local backend
- [x] `eas.json`, invite links that open the app, privacy manifest, no backups on Android, no permission the app does not use
- [x] `docs/LAUNCH.md` and `docs/RUNBOOK.md`
- [ ] Pictures and both videos on real phones, and everything in step 7 of `LAUNCH.md`
- [x] An Android release build, made here with Gradle and run in an emulator: starts, signs in with a code, shows plans, and shows them again after a restart with no connection. It found five faults nothing else had shown, two of which closed the app at once
- [x] Phase review: 16 findings, all fixed but one left as it is (CI runs on pull requests and `main`, not on every branch push)
