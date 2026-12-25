# Decisions

Newest last. Locked decisions are in `SPEC.md` section 1 and need the owner's approval to change.

**D-001 Repository.** The owner chose this repository for I'll Do It. The previous project was removed earlier and remains in git history at `6243ee3`. Work happens on `claude/relaxed-einstein-gifax3`.

**D-002 Toolchain.** pnpm workspaces, Node 22.13+, TypeScript 6.0 (typescript-eslint and Expo SDK 58 do not support 7 yet), React 19.3.0 and React Native 0.88.2 (the versions Expo SDK 58 pins). Only one copy of React Native may exist in the monorepo.

**D-003 `.ts` in relative imports inside `packages/shared`.** Expo loads `app.config.ts` through Node's own TypeScript support, which needs full file names.

**D-004 Provider default is fake, and production refuses fakes.** A forgotten variable therefore stops a production build. `scripts/check-fake-guard.sh` proves it for both apps.

**D-005 Database denies by default.** The first migration removes the automatic grants on new tables, sequences, and functions. Later migrations grant each privilege by name. Server-only objects go in the `private` schema.

**D-006 Payers use Stripe `Customer` objects.** Checked 2026-12-25: https://docs.stripe.com/payments/mobile/accept-payment says the Payment Sheet does not support customer-configured Accounts and only supports `Customer`. The saved-card part of the same page also shows an Accounts v2 tab, so the page conflicts with itself. We follow the explicit limitation and recheck in Phase 5.

**D-007 Worker accounts.** Accounts v2 with the `recipient` configuration and the `stripe_balance.stripe_transfers` capability (https://docs.stripe.com/connect/accounts-v2). The documented examples use a preview API version, so Phase 5 must pin and recheck it.

**D-008 Authorization windows.** Stripe lists about 5 days for merchant-initiated Visa and 7 for other major cards (https://docs.stripe.com/payments/place-a-hold-on-a-payment-method). Authorizing a saved card 48 hours before a job is merchant-initiated, so the shorter window applies. Code reads `capture_before`.

**D-009 1099 responsibility.** With the platform collecting fees and setting pricing, Stripe's page says the platform files the applicable forms (https://docs.stripe.com/connect/tax-reporting). Stripe's tax reporting produces them, but the duty is the platform's. Goes in `LAUNCH.md`.

**D-010 Local backend.** Verified in this environment with Docker on Supabase CLI 3.8.0. Set `SUPABASE_INTERNAL_IMAGE_REGISTRY=ghcr.io` if the default image registry rate-limits. The native runtime is the fallback without Docker; it is experimental and will not run as root (https://supabase.com/docs/guides/local-development/docker-and-native-runtimes).

**D-011 Holding customer money.** Capturing at completion and paying the worker later may raise state money-transmission questions. An attorney must confirm the structure before live payments. Goes in `LAUNCH.md`.
