# I'll Do It

A US marketplace for hiring people for everyday jobs. In development: see [docs/PLAN.md](docs/PLAN.md) for what exists.

## Run it locally

No accounts or keys needed. You need Node 22.13+, pnpm (`corepack enable`), and Docker.

```sh
pnpm install
pnpm db:start      # local Supabase; applies migrations
pnpm demo          # made-up neighbors near ZIP code 48220, with accounts to sign in as
pnpm dev:web       # http://localhost:3000
pnpm dev:mobile    # then press w for web, i for iOS simulator, a for Android emulator
```

Codes stay on your computer. To read the newest emailed or texted code, run:

```sh
docker exec supabase_db_illdoit psql -U postgres -Atc "select body from private.outbox order by id desc limit 1"
```

For the admin console, run `pnpm dev:web` and open <http://localhost:3000/admin>. Sign in as `demo.owner@example.com` with the
code from the command above. The first time, it asks you to set up any authenticator app.

No key is needed for payments. A test build asks how a made-up card should behave: works, is declined, or needs
the bank's approval. Payouts and Pro are pretend too. The real card sheet and store purchase need a development
build, because Expo Go does not contain them, and the keys listed in `.env.example`.

To make it snow on a weather plan, run `pnpm forecast 48220 snow 3`. Rain, wind, and freeze work too.

To use the app from a real phone, connect it to the same network as your computer.

If image downloads are rate-limited, run `export SUPABASE_INTERNAL_IMAGE_REGISTRY=ghcr.io` first.
Without Docker, see the [native runtime](https://supabase.com/docs/guides/local-development/docker-and-native-runtimes).

## Check it

```sh
pnpm check         # types, lint, format, unit tests
pnpm db:test       # these need pnpm db:start
pnpm test:sign-in
pnpm test:sender
pnpm test:jobs
pnpm test:trust # ID checks, picture checks, licenses, sharing a job, deleting an account
pnpm test:staff # the admin console's functions, with a real second factor
pnpm test:payments # post to payout, extras, stages, refunds, disputes; the ledger must balance
pnpm test:plans    # repeating and weather jobs, watching someone arrive, notifications
pnpm check:store   # store texts against the stores' limits
pnpm test:load     # 100,000 made-up jobs. Fills the local database: run pnpm db:reset afterwards
APP_ENV=development pnpm build:web && APP_ENV=development pnpm export:mobile
bash scripts/check-fake-guard.sh
bash scripts/secret-scan.sh
```

## Layout

| Path              | What                                                      |
| ----------------- | --------------------------------------------------------- |
| `apps/mobile`     | iPhone and Android app (Expo)                             |
| `apps/web`        | Public site, legal pages, account deletion, admin console |
| `packages/shared` | Identity, providers, money, job states, the catalog       |
| `supabase`        | Migrations, database tests, server functions              |
| `store`           | Store listings, privacy answers, reviewer notes, pictures |
| `docs`            | Spec, plan, decisions, threat model, launch, runbook      |
