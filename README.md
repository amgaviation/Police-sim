# I'll Do It

A US marketplace for hiring people for everyday jobs. In development: see [docs/PLAN.md](docs/PLAN.md) for what exists.

## Run it locally

No accounts or keys needed. You need Node 22.13+, pnpm (`corepack enable`), and Docker.

```sh
pnpm install
pnpm db:start      # local Supabase; applies migrations
pnpm demo          # made-up neighbors near ZIP code 48220, with two accounts to sign in as
pnpm dev:web       # http://localhost:3000
pnpm dev:mobile    # then press w for web, i for iOS simulator, a for Android emulator
```

Codes stay on your computer. To read the newest emailed or texted code, run:

```sh
docker exec supabase_db_illdoit psql -U postgres -Atc "select body from private.outbox order by id desc limit 1"
```

To use the app from a real phone, connect it to the same network as your computer.

If image downloads are rate-limited, run `export SUPABASE_INTERNAL_IMAGE_REGISTRY=ghcr.io` first.
Without Docker, see the [native runtime](https://supabase.com/docs/guides/local-development/docker-and-native-runtimes).

## Check it

```sh
pnpm check         # types, lint, format, unit tests
pnpm db:test       # these four need pnpm db:start
pnpm test:sign-in
pnpm test:sender
pnpm test:jobs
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
| `docs`            | Spec, plan, decisions, threat model                       |
