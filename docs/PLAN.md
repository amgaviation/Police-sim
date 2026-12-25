# Plan

Resume here. Each phase ends with a fresh-eyes review against `SPEC.md`, fixes, then a report to the owner.

## Phase 1: spec, threat model, scaffold, CI

- [x] SPEC, THREAT_MODEL, DECISIONS, PLAN
- [x] Monorepo with mobile, web, shared, supabase
- [x] Provider guard, money math, job state machine, with tests
- [x] Database denies by default, with tests
- [x] CI: typecheck, lint, tests, builds, database tests, secret scan, audit, static analysis
- [ ] Phase review done and confirmed findings fixed

## Phase 2: design

- [ ] Three directions, each as home, job post, and worker profile
- [ ] **Owner picks one (planned pause)**
- [ ] Token system and core components from the pick; design lab removed

## Phase 3: schema, security, auth, catalog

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

- [ ] Icons, screenshots, listings, privacy labels, data safety, review notes, build config, runbook, `LAUNCH.md`
