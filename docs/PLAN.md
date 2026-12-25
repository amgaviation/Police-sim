# Plan

Resume here. Each phase ends with a fresh-eyes review against `SPEC.md`, fixes, then a report to the owner.

## Phase 1: spec, threat model, scaffold, CI

- [x] SPEC, THREAT_MODEL, DECISIONS, PLAN
- [x] Monorepo with mobile, web, shared, supabase
- [x] Provider guard, money math, job state machine, with tests
- [x] Database denies by default, with tests
- [x] CI: typecheck, lint, tests, builds, database tests, secret scan, audit, static analysis
- [x] Phase review done: 15 findings
- [ ] Findings fixed (all 15 open; the job lifecycle and payment timing ones must be settled before the Phase 3 schema)

### Open Phase 1 review findings

1. Unset `APP_ENV` lets a release build ship fakes.
2. Root `.env` is ignored by both apps.
3. `in_progress` has no system or admin exit; `submitted` has no admin exit; `en_route` has no system exit.
4. No capture is defined for a job disputed before submit; resubmitting after a fix must not capture twice.
5. No dispute after completion. Owner decision: how long the window is.
6. Worker instant book has no transition, and would allow book, read address, cancel. Owner decision: who may instant-book.
7. No held state for "Something else", no milestones, no no-show, and a worker cancelling ends the job.
8. `service_role` still gets every privilege on new tables, including the future ledger and audit log.
9. Database tests miss write grants, sequences, materialized views, and definer functions.
10. CodeQL findings do not block a merge without a GitHub rule.
11. Secret scan misses secrets added in merge commits.
12. The provider guard checks names, not keys, and does not cover Edge Functions.
13. Edge Functions are outside lint and typecheck.
14. Threat model gaps: realtime channels, definer functions, account sharing, URL-scheme interception, key rotation, store and update accounts, identity linking, referral abuse, faked arrival.
15. Production accepts the placeholder bundle ID, and a test hardcodes it.

## Phase 2: design

- [x] Three directions, each as home, job post, and worker profile (`/design-lab/<yard-sign|the-block|work-order>/<home|post|worker>?theme=dark`)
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
