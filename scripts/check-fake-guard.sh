#!/usr/bin/env bash
# Proves that release builds of both apps stop when the configuration is unsafe.
set -uo pipefail
cd "$(dirname "$0")/.."
status=0

expect_refusal() {
  local label=$1 message=$2 output
  shift 2
  if output=$(env "$@" 2>&1); then
    echo "FAIL: $label was accepted"
    status=1
  elif ! grep -qF "$message" <<<"$output"; then
    echo "FAIL: $label failed for a different reason:"
    echo "$output"
    status=1
  else
    echo "ok: $label refused"
  fi
}

web=(pnpm --filter @illdoit/web build)
mobile=(pnpm --filter @illdoit/mobile exec expo config --json)
fakes='Production cannot use fake providers'
unset_env='must set APP_ENV'
expect_refusal 'web, production with a fake' "$fakes" APP_ENV=production PROVIDER_PAYMENTS=fake "${web[@]}"
expect_refusal 'mobile, production with a fake' "$fakes" APP_ENV=production PROVIDER_PAYMENTS=fake "${mobile[@]}"
expect_refusal 'web, APP_ENV missing' "$unset_env" -u APP_ENV "${web[@]}"
expect_refusal 'mobile, APP_ENV missing on the build service' "$unset_env" -u APP_ENV EAS_BUILD=true "${mobile[@]}"
expect_refusal 'mobile, APP_ENV missing in a production bundle' "$unset_env" -u APP_ENV pnpm --filter @illdoit/mobile export
exit "$status"
