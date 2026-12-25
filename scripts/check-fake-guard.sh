#!/usr/bin/env bash
# Proves that production builds of both apps stop when a provider is fake.
set -uo pipefail
cd "$(dirname "$0")/.."
status=0

expect_refusal() {
  local label=$1 output
  shift
  if output=$(APP_ENV=production PROVIDER_PAYMENTS=fake "$@" 2>&1); then
    echo "FAIL: $label accepted a fake provider in production"
    status=1
  elif ! grep -q 'Production cannot use fake providers' <<<"$output"; then
    echo "FAIL: $label failed for a different reason:"
    echo "$output"
    status=1
  else
    echo "ok: $label refused"
  fi
}

expect_refusal web pnpm --filter @illdoit/web build
expect_refusal mobile pnpm --filter @illdoit/mobile exec expo config --json
exit "$status"
