# I'll Do It: product specification

A US marketplace for hiring people for everyday jobs. One account can both hire and work. Everyone is 18 or older.

Requirement IDs are stable. Tests, reviews, and `PLAN.md` refer to them. Items marked **[derived]** fill a gap in the owner's brief and can be changed; everything else comes from the brief.

## 0. Ground rules

- **G1** Ask the owner before: creating, changing, or paying for any hosted resource; touching an existing Supabase or Vercel project; using live payment keys; submitting to a store; changing a locked decision (section 1).
- **G2** The repository is public. No secrets, real personal data, or private business details.
- **G3** Never claim something works without a command result or screenshot from the session. List what could not be checked as unverified.
- **G4** Read current official docs before using each library API.

## 1. Locked decisions

- **L1** Monorepo, TypeScript strict. `apps/mobile` Expo SDK 58+ and Expo Router. `apps/web` Next.js: public site, legal pages, web account deletion, admin console. `supabase/` Postgres, PostGIS, Auth, Storage, Realtime, Edge Functions. `packages/shared` schemas, domain logic, service catalog.
- **L2** Local Supabase for development. Without Docker, use the CLI's native runtime.
- **L3** Payments, identity, background checks, SMS, push, email, maps, weather, and image moderation each sit behind an interface with a local fake. The whole app runs with no keys. Production builds fail if a fake is configured. Membership (RevenueCat) follows the same rule **[derived]**.
- **L4** Name, slug, bundle ID, URL scheme, and domain live only in `packages/shared/identity.json`. Bundle ID is `com.example.illdoit` until the owner supplies the real one.
- **L5** Commission rates, membership price, cancellation fees, and auto-release time are database settings. Starting values: 15% standard commission, 8% Pro, $0 customer fee, 48-hour auto-release.

## 2. Service catalog

- **C1** Data-driven and editable in admin. At least 28 categories and 600 distinct services, with no filler or near-duplicates.
- **C2** Each service has: plain name, search synonyms, its own intake questions, allowed pricing types (fixed, hourly, per visit, open to offers), photo prompts, and a risk tier.
- **C3** Categories cover at least: errands and trash; lawn and garden; snow and ice; handyman; cleaning; pets; auto repair and detailing; moving and hauling; delivery and shopping; assembly and mounting; plumbing, electrical, HVAC, appliances; remodeling and construction; roofing, gutters, exterior; pools; tech help and smart home; senior help (non-medical); childcare; tutoring and lessons; events; photo, video, creative; beauty; fitness and wellness; business and admin help; organizing and house-sitting; farm, land, livestock; boats, RVs, powersports; locks and security; rental property care; tailoring, furniture, and item repair.
- **C4** "Something else" is always available. It is held for a tier decision (keyword rules, then a person if unclear) before workers can see it **[derived]**.
- **C5** An automated check enforces the counts, unique names, valid tiers, intake questions, and near-duplicate detection.

## 3. Customer

- **CU1** Browse and search without an account. "my sink is leaking" finds the right services.
- **CU2** Post a job in under 60 seconds: service, questions, photos or video, time, budget.
- **CU3** Modes: now, scheduled, recurring, conditional ("plow whenever it snows more than 2 inches", from National Weather Service data).
- **CU4** Saved home, vehicle, and pet profiles pre-fill jobs.
- **CU5** Compare offers, invite a worker, instantly book a worker, rebook favorites.
- **CU6** Chat, live status, arrival tracking, before and after photos, approve, tip, review, receipts, disputes.
- **CU7** Referrals (named in Phase 7 of the brief). Reward amount is a database setting, starting at $0 until the owner sets it **[derived]**.

## 4. Worker

- **W1** Guided onboarding; services, rates, radius, availability.
- **W2** Map and list feed of nearby jobs, alerts, offers, instant book.
- **W3** Calendar, on-my-way, timer, photo proof, change orders the customer must approve.
- **W4** Earnings, payouts, mileage and expense export.
- **W5** Pro membership: lower commission, offer templates, analytics, client list, longer job history. Pro never affects search ranking; a test proves ranking ignores it.

## 5. Admin

- **A1** Users, verification queue, license queue, disputes, refunds, moderation, catalog, fees, metrics.
- **A2** Feature flags by state and ZIP.
- **A3** Append-only audit log of every admin action.
- **A4** Admin accounts require MFA, checked on the server for every admin operation.

## 6. Job lifecycle

- **J1** Status changes only through server functions that follow one transition table. `packages/shared/src/job-state.ts` is the reference; a test proves the database copy matches.
- **J2** States: draft, held, open, booked, en_route, in_progress, submitted, disputed, completed, cancelled, expired.
- **J3** Payment status is tracked separately from job status. A job cannot start while its authorization has failed **[derived]**.
- **J4** Recurring and conditional plans create one ordinary job per visit. Each visit is priced, authorized, approved, and reviewed on its own **[derived]**.
- **J5** A conditional plan states its trigger, location, price, and monthly visit limit before the customer commits. The same storm cannot trigger two visits **[derived]**.
- **J6** A change order freezes the new amount until the customer approves it. Approval needs a new or increased authorization before the extra work is payable **[derived]**.
- **J7** Accepting an offer or booking is atomic: two people cannot book the same slot, and one job cannot have two workers **[derived]**.

- **J8** "Something else" jobs start as `held`, unseen by workers, until they have a risk tier **[derived]**.
- **J9** When a worker drops out of a posted job it goes back to `open` with the same details. A direct booking is cancelled instead, and the customer is offered other workers **[derived]**.
- **J10** A no-show is a cancellation with the reason `no_show`, recorded against whoever missed. It decides the fee and the refund **[derived]**.
- **J11** If started work stalls, the system opens a dispute, so no job is ever stranded **[derived]**.
- **J12** A worker can take a posted job without an offer only if the customer turned that on for the job; it is off by default. For these jobs the exact address appears only from a set time before the start (setting, 24 hours). Workers who take jobs and drop them after seeing the address are limited and flagged **[derived]**.
- **J13** A customer can dispute a completed job until a window closes (setting, 72 hours after completion) **[derived]**.

## 7. Payments

- **P1** Stripe Connect, separate charges and transfers. The platform is the business of record. Workers are Accounts v2 connected accounts with the recipient configuration.
- **P2** Payers are Stripe `Customer` objects: the mobile Payment Sheet docs say it does not support customer-configured Accounts (see D-006).
- **P3** Save the card at booking. Authorize no earlier than 48 hours before the start. Read `capture_before` from each charge; never assume a window. Multi-day jobs use milestones.
- **P4** Capture at completion (when the worker submits). Transfer with `source_transaction` after the customer approves or auto-release passes.
- **P5** Handle failed authorization, partial refunds, disputes, transfer reversals, and negative balances.
- **P6** Double-entry ledger in integer cents that reconciles with Stripe. Entries are append-only; corrections are new entries.
- **P7** Money operations are server-side only and idempotent.
- **P8** Show the full price, with every fee, before the customer commits. Never use the word "escrow".
- **P9** Job payments: cards, Apple Pay, Google Pay. Pro: Apple and Google in-app purchase through RevenueCat, entitlement enforced on the server.
- **P10** Stripe Connect tax reporting for 1099s. No thresholds in code.
- **P11** Tips go 100% to the worker **[derived]**.
- **P12** Each authorization is captured at most once. Submitting again after a fix reuses the first capture **[derived]**.
- **P13** A job disputed before submission is captured before `capture_before` passes, so the money is there to divide. The decision is then paid out as a transfer, a refund, or both **[derived]**.
- **P14** A multi-day job has one job status and several milestones. Each milestone has its own amount, authorization, submission, approval, and transfer **[derived]**.
- **P15** A dispute won after payout reverses the transfer first. If the worker's balance cannot cover it, the platform pays the customer and records what the worker owes **[derived]**.

## 8. Trust, safety, legal

- **T1** Risk tiers, enforced on the server:
  1. Open tasks: ID verification and 18+.
  2. In-home, pet, and similar: ID plus background check.
  3. Licensed trades: ID, background check, and a verified state license with expiry tracking. Unknown rule for a state and service: block, and send to manual review.
  4. Off at launch until the owner enables them: childcare, senior help, passenger transport.
  5. Prohibited: medical care, legal advice, weapons, drugs, sexual services, hazardous-material removal.
- **T2** License rules are never invented. Each row needs an official source URL and stays `unconfirmed` until a person approves it. Only approved rows can unblock work.
- **T3** Background checks use the provider's hosted flow with FCRA disclosure, authorization, pre-adverse, and adverse action steps. Store status only, never report contents.
- **T4** Hide exact addresses until booking. Before that, show an approximate area. Never expose phone numbers.
- **T5** Block, report, content filtering, off-platform payment warnings, trip sharing, and an emergency button that opens a 911 call.
- **T6** Reviews only from completed jobs, revealed once both sides submit or 14 days pass. Negative reviews are never suppressed. Removal needs a content-policy reason and is logged.
- **T7** Draft terms, privacy policy, contractor agreement, and cancellation policy, each marked "requires attorney review".

## 9. Security

- **S1** Row-level security on every table, deny by default, with tests proving one user cannot read or change another's data.
- **S2** Job status and money change only through server functions.
- **S3** Target OWASP ASVS Level 2 and MASVS. Threat model comes before the schema: `THREAT_MODEL.md`.
- **S4** Sign in with Apple, Google, and email code, plus phone verification. Re-authenticate for payout, email, and phone changes.
- **S5** Secure token storage, private buckets with signed URLs, location data stripped from photos, rate limits, verified webhooks, device attestation on high-risk actions, no personal data in logs.
- **S6** In-app account deletion and data export, keeping only records the law requires.
- **S7** CI: typecheck, lint, tests, secret scan, dependency audit, static analysis.

## 10. Design

- **D1** Brand: a capable neighbor raising a hand. Warm, direct, confident, plain words.
- **D2** Tokens first: type, color, spacing, elevation, motion, haptics, icons, light and dark. Native tabs, sheets, and gestures on each platform.
- **D3** One accent color, one distinctive type pairing. No purple gradients, emoji as icons, generic card grids, lorem ipsum, or stock templates.
- **D4** WCAG 2.2 AA, text scaling to 200%, screen reader labels, reduced motion, 44pt / 48dp targets.
- **D5** Skeletons instead of spinners, optimistic updates, smooth long lists, drafts that survive losing signal.
- **D6** Every screen has designed empty, loading, error, and offline states. Every screen is captured on small and large phones in both themes, critiqued, and fixed.

## 11. Done when

- **X1** A new developer runs the app, admin, and backend locally with no keys by following the README.
- **X2** End-to-end tests pass: post to payout, direct booking, recurring job, change order, cancellation, dispute with refund, blocked unlicensed worker, account deletion.
- **X3** Every table has passing access-control tests. The ledger balances after every payment test.
- **X4** The catalog validates at 28+ categories and 600+ services.
- **X5** Typecheck, lint, tests, secret scan, and dependency audit pass in CI.
- **X6** No placeholder screens, dead buttons, or TODOs in shipped code.
- **X7** `docs/LAUNCH.md` lists every step only the owner can do, in order, with exact accounts, variable names, costs, and links.
- **X8** A load test passes with 100,000 seeded jobs (Phase 8).
