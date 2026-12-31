#!/usr/bin/env bash
# Runs one CI suite as a single leased unit: evidence preparation, the suite
# itself, and any evidence normalization.
#
# Preparation deletes this suite's evidence files and normalization rewrites
# them, so neither may run outside the lock. Before this script existed they sat
# on either side of the wrapper in package.json, which meant a script that was
# refused the lock had already destroyed the evidence of the last run.
set -uo pipefail

# Resolved from this script's location, not the caller's cwd: workspace-local
# entry points run from apps/web, and the helpers live at the repository root.
SCRIPT_DIRECTORY="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPOSITORY_ROOT="$(dirname -- "$SCRIPT_DIRECTORY")"

# TIME-ZONE-DATA-1: the pinned Node reads zone data only at start, from this
# variable. A local suite (laptop, cloud lane) gets the vendored 2026f files
# unless the caller set it already (CI does; a set value is then checked by
# the zone-data guard, never replaced here).
export ICU_TIMEZONE_FILES_DIR="${ICU_TIMEZONE_FILES_DIR:-$REPOSITORY_ROOT/zone-data/icu}"

usage() {
  echo "usage: run-suite.sh <suite-id> [--normalize-playwright] -- <command> [args...]" >&2
  exit 2
}

SUITE="${1:-}"
[ -n "$SUITE" ] || usage
shift

NORMALIZE_PLAYWRIGHT=""
if [ "${1:-}" = "--normalize-playwright" ]; then
  NORMALIZE_PLAYWRIGHT=1
  shift
fi

[ "${1:-}" = "--" ] || usage
shift
[ "$#" -gt 0 ] || usage

# NEW-YEAR-1, on packet/NEW-YEAR-1-clock ONLY, never to land: every suite of one
# full run with the runner's clock on another day.
if [ -n "${GITHUB_ACTIONS:-}" ]; then
  image="$(grep -ohE 'postgres@sha256:[0-9a-f]{64}' "$REPOSITORY_ROOT/test/helpers/postgres-container.ts" | head -1)"
  docker pull --quiet "$image" || docker pull --quiet "$image" || true
  sudo timedatectl set-ntp false
  sudo systemctl stop chrony systemd-timesyncd 2>/dev/null || true
  began="$(date +%s)"
  up="$(cut -d. -f1 /proc/uptime)"
  sudo date -u -s "2027-01-02T12:00Z"
  trap 'sudo date -u -s "@$((began + $(cut -d. -f1 /proc/uptime) - up))"' EXIT
fi

node --import tsx "$REPOSITORY_ROOT/test/helpers/prepare-reachability-evidence.ts" "$SUITE"
PREPARE_RC="$?"
if [ "$PREPARE_RC" -ne 0 ]; then
  exit "$PREPARE_RC"
fi

"$@"
SUITE_RC="$?"
if [ "$SUITE_RC" -ne 0 ]; then
  exit "$SUITE_RC"
fi

if [ -n "$NORMALIZE_PLAYWRIGHT" ]; then
  node --import tsx "$REPOSITORY_ROOT/test/helpers/normalize-playwright-evidence.ts" "$SUITE"
  exit "$?"
fi
