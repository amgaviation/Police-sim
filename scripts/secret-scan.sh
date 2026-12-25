#!/usr/bin/env bash
# Scans every commit made since this project started, merges included, and the current files.
# Fails if nothing was scanned: the scanner reports success when git refuses to read the repo.
set -euo pipefail
cd "$(dirname "$0")/.."
start=6243ee3
image=ghcr.io/gitleaks/gitleaks:v8.30.1

output=$(docker run --rm -v "$PWD:/repo:ro" \
  -e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e GIT_CONFIG_VALUE_0=/repo \
  "$image" git /repo --redact --no-banner --no-color --log-opts="-m $start..HEAD" 2>&1) || {
  echo "$output"
  exit 1
}
echo "$output"
grep -qE '[1-9][0-9]* commits scanned' <<<"$output" || {
  echo 'FAIL: no commits were scanned'
  exit 1
}

files=$(mktemp -d)
trap 'rm -rf "$files"' EXIT
git archive HEAD | tar -x -C "$files"
chmod -R a+rX "$files"
docker run --rm -v "$files:/files:ro" "$image" dir /files --redact --no-banner --no-color
