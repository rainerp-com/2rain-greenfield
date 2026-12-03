#!/usr/bin/env bash
# Frozen dependency install for CI, retried on transient registry/network errors.
# Gate semantics are unchanged: the install is still `--frozen-lockfile`, and it
# must exit 0 or the job fails (a lockfile mismatch fails all three attempts).
set -uo pipefail

export npm_config_fetch_retries="${npm_config_fetch_retries:-5}"
export npm_config_fetch_retry_mintimeout="${npm_config_fetch_retry_mintimeout:-10000}"
export npm_config_fetch_retry_maxtimeout="${npm_config_fetch_retry_maxtimeout:-60000}"

delays=(10 30)
attempt=1
max=$((${#delays[@]} + 1))
while true; do
  corepack pnpm install --frozen-lockfile --reporter=append-only
  status=$?
  if [ "$status" -eq 0 ]; then
    exit 0
  fi
  if [ "$attempt" -ge "$max" ]; then
    echo "ci-install: attempt $attempt/$max failed with exit $status; giving up." >&2
    exit "$status"
  fi
  delay="${delays[$((attempt - 1))]}"
  echo "ci-install: attempt $attempt/$max failed with exit $status; retrying in ${delay}s." >&2
  sleep "$delay"
  attempt=$((attempt + 1))
done
