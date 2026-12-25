# I'll Do It

A US marketplace for hiring people for everyday jobs. In development: see [docs/PLAN.md](docs/PLAN.md) for what exists.

## Run it locally

No accounts or keys needed. You need Node 22.13+, pnpm (`corepack enable`), and Docker.

```sh
pnpm install
pnpm db:start      # local Supabase; applies migrations
pnpm dev:web       # http://localhost:3000
pnpm dev:mobile    # then press w for web, i for iOS simulator, a for Android emulator
```

If image downloads are rate-limited, run `export SUPABASE_INTERNAL_IMAGE_REGISTRY=ghcr.io` first.
Without Docker, see the [native runtime](https://supabase.com/docs/guides/local-development/docker-and-native-runtimes).

## Check it

```sh
pnpm check         # types, lint, format, unit tests
pnpm db:test       # database tests, needs pnpm db:start
APP_ENV=development pnpm build:web && APP_ENV=development pnpm export:mobile
bash scripts/check-fake-guard.sh
bash scripts/secret-scan.sh
```

## Layout

| Path              | What                                                      |
| ----------------- | --------------------------------------------------------- |
| `apps/mobile`     | iPhone and Android app (Expo)                             |
| `apps/web`        | Public site, legal pages, account deletion, admin console |
| `packages/shared` | Identity, provider rules, money, job state machine        |
| `supabase`        | Migrations, database tests, server functions              |
| `docs`            | Spec, plan, decisions, threat model                       |
