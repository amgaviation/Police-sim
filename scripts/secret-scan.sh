#!/usr/bin/env bash
# Scans every commit made since this project started. Fails if nothing was scanned,
# because the scanner reports success when git refuses to read the repository.
set -euo pipefail
cd "$(dirname "$0")/.."
start=6243ee3
output=$(docker run --rm -v "$PWD:/repo:ro" \
  -e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e GIT_CONFIG_VALUE_0=/repo \
  ghcr.io/gitleaks/gitleaks:v8.30.1 \
  git /repo --redact --no-banner --no-color --log-opts="$start..HEAD" 2>&1) || {
  echo "$output"
  exit 1
}
echo "$output"
grep -qE '[1-9][0-9]* commits scanned' <<<"$output" || {
  echo 'FAIL: no commits were scanned'
  exit 1
}
