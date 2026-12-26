# I'll Do It

Marketplace app. Read `docs/SPEC.md` (requirements), `docs/PLAN.md` (where we are), `docs/DECISIONS.md`, and `docs/THREAT_MODEL.md` before changing anything.

- Ask the owner first: see G1 in `docs/SPEC.md`.
- Public repository: no secrets, no real personal data.
- Commands: `pnpm check`, `APP_ENV=development pnpm build:web`, `APP_ENV=development pnpm export:mobile`, `pnpm db:start`, `pnpm db:test`.
- Every new table: RLS, explicit grants, and a two-user test in the same change.
- Money is integer cents, server-side, idempotent. Never write "escrow".
- Fees and times are database settings, not constants.
- Name, bundle ID, and domain come from `packages/shared/identity.json` only.
- Check current official docs before using a library API. Add Expo packages at the version Expo SDK 58 expects.
