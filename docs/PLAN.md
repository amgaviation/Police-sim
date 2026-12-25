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
- [ ] Native sheet and the `confirm` haptic, built with their first use in Phase 4
- [ ] Check on a real iPhone and Android phone: native tabs, headers, haptics, VoiceOver, TalkBack, 200% text

Screens read invented data from `apps/mobile/src/samples.ts`. Delete that file when Phase 4 wires the last of them. Preview in a browser with `?scale=2` for 200% text.

## Phase 3: schema, security, auth, catalog

- [ ] Provider guard inside Edge Functions, checking that keys work, not only names
- [ ] Schema with RLS and two-user tests for every table (S1)
- [ ] Sign-in, phone verification, re-authentication (S4)
- [ ] Catalog of 28+ categories and 600+ services with validator (C1 to C5)
- [ ] Search (CU1)

## Phase 4: core loop

- [ ] Post, offer, book, chat, do the job, approve, review
- [ ] Address privacy, photo metadata removal, live status

## Phase 5: payments

- [ ] Ledger, authorization, capture, transfer, refunds, disputes, reversals (P1 to P11)
- [ ] Pro membership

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
