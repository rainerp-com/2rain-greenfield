#!/usr/bin/env bash
set -euo pipefail

readonly gitleaks_image='ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f'
readonly synthetic_rule_id='north-star-synthetic-test-secret'
readonly history_cutoff='4af5ec4d004f4192c8acd5b75bbbda70db9b206f'

repository_root=$(git rev-parse --show-toplevel)
common_git_directory=$(git rev-parse --path-format=absolute --git-common-dir)
evidence_directory=${SECURITY_EVIDENCE_DIR:-"$repository_root/test-results/security"}
mkdir -p "$evidence_directory"
evidence_directory=$(cd "$evidence_directory" && pwd -P)

dependency_report="$evidence_directory/dependency-audit.json"
dependency_stderr="$evidence_directory/dependency-audit.stderr"
clean_report="$evidence_directory/gitleaks-clean.json"
negative_report="$evidence_directory/gitleaks-negative.json"
summary_report="$evidence_directory/summary.json"

# Everything outside the cutoff's ancestry grows with every lane branch, so it is
# divided into parts. A commit's part is the leading digit of its own hash, never
# its position in a list: each job fetches at its own moment while branches move.
# Each part takes four of the sixteen digits, so new commits spread evenly; which
# four balances the diff bytes of the history as it stood on 2026-12-19.
readonly remainder_parts=(1 2 3 4)
# Gitleaks takes --log-opts as one argument, and Linux limits one argument to
# 128 KiB (about 3,100 commits). It splits that argument on single spaces.
readonly history_batch_size=1000

work_directory=$(mktemp -d /tmp/north-star-secret-scan-XXXXXX)
cleanup() {
  rm -rf -- "$work_directory"
}
trap cleanup EXIT

remainder_part_commits() {
  local digits
  case "$1" in
    1) digits='034d' ;;
    2) digits='15be' ;;
    3) digits='267f' ;;
    4) digits='89ac' ;;
    *)
      printf 'Unknown remainder part %s.\n' "$1" >&2
      return 1
      ;;
  esac
  LC_ALL=C sed -n "/^[$digits]/p" "$work_directory/remainder"
}

# Every divided job proves that the whole division covers the history it sees:
# the ancestry and all the parts together are the list of all commits, and since
# that list names each commit once, so does the division.
check_history_division() {
  local part
  git rev-list --all | LC_ALL=C sort >"$work_directory/all"
  git rev-list "$history_cutoff" >"$work_directory/ancestry"
  git rev-list --all "^$history_cutoff" >"$work_directory/remainder"
  cp "$work_directory/ancestry" "$work_directory/divided"
  printf 'Security history ancestry: %d commits.\n' \
    "$(wc -l <"$work_directory/ancestry")"
  for part in "${remainder_parts[@]}"; do
    remainder_part_commits "$part" >"$work_directory/remainder-$part"
    cat "$work_directory/remainder-$part" >>"$work_directory/divided"
    printf 'Security history remainder-%s: %d commits.\n' \
      "$part" "$(wc -l <"$work_directory/remainder-$part")"
  done
  LC_ALL=C sort -o "$work_directory/divided" "$work_directory/divided"
  if ! cmp --silent "$work_directory/all" "$work_directory/divided"; then
    printf 'Secret scan ranges do not cover the Git history exactly once (%d commits, %d divided).\n' \
      "$(wc -l <"$work_directory/all")" \
      "$(wc -l <"$work_directory/divided")" >&2
    exit 1
  fi
  printf 'Security history scope %s is one part of %d commits, each covered once.\n' \
    "$history_scope" "$(wc -l <"$work_directory/all")"
}

history_scope=${SECURITY_HISTORY_SCOPE:-all}
history_options=''
history_commits=''
case "$history_scope" in
  all) ;;
  ancestry | remainder-[1-4])
    # The pinned Gitleaks version normally passes --full-history --all
    # --diff-filter=tuxdb. The ancestry is the fixed range up to the cutoff; a
    # remainder part names its commits explicitly.
    git merge-base --is-ancestor "$history_cutoff" HEAD
    check_history_division
    if [[ $history_scope == ancestry ]]; then
      history_options="--full-history --diff-filter=tuxdb $history_cutoff"
    else
      history_commits="$work_directory/$history_scope"
    fi
    ;;
  *)
    printf 'Unknown security history scope %s.\n' "$history_scope" >&2
    exit 1
    ;;
esac

rm -f -- "$evidence_directory"/gitleaks-clean*.json
printf '[]\n' >"$negative_report"

docker_mounts=(
  --volume "$repository_root:$repository_root:ro"
  --volume "$evidence_directory:$evidence_directory:rw"
)

case "$common_git_directory/" in
  "$repository_root/"*) ;;
  *) docker_mounts+=(--volume "$common_git_directory:$common_git_directory:ro") ;;
esac

# A clone that borrows objects from another repository needs those mounted too.
if [[ -f $common_git_directory/objects/info/alternates ]]; then
  while IFS= read -r alternate; do
    docker_mounts+=(--volume "$alternate:$alternate:ro")
  done <"$common_git_directory/objects/info/alternates"
fi

# Gitleaks v8.30.1 exits 0 when its own `git log` fails: it logs the error and
# reports no leaks. An error line therefore fails the scan here.
run_gitleaks() {
  local target=$1
  local report=$2
  local history=$3
  shift 3

  local log="$work_directory/gitleaks.log" statuses
  local git_options=()
  if [[ -n $history ]]; then
    git_options=(--log-opts "$history")
  fi

  docker run --rm \
    --user "$(id -u):$(id -g)" \
    "${docker_mounts[@]}" \
    "$@" \
    --workdir "$repository_root" \
    "$gitleaks_image" \
    git \
    "${git_options[@]}" \
    --no-banner \
    --no-color \
    --redact=100 \
    --config "$repository_root/.github/security/gitleaks.toml" \
    --report-format json \
    --report-path "$report" \
    "$target" 2>&1 | tee "$log"
  statuses=("${PIPESTATUS[@]}")
  if ((statuses[0] != 0)); then return "${statuses[0]}"; fi
  if ((statuses[1] != 0)) || grep -Eq '^[^ ]+ (ERR|FTL) ' "$log"; then
    printf 'Gitleaks reported an error without failing.\n' >&2
    return 2
  fi
}

# Scans a list of commits in batches, each with its own report. Every batch runs;
# the result is the first failure, whether a finding or a scanner error.
scan_commits() {
  local commits=() batch=() offset report batch_status status=0 number=0
  mapfile -t commits <"$1" || return 1
  if ((${#commits[@]} == 0)); then
    # Git would read an empty list as HEAD, so there is nothing to run.
    printf 'Security history scope %s has no commits; it passes empty.\n' \
      "$history_scope"
    return 0
  fi
  for ((offset = 0; offset < ${#commits[@]}; offset += history_batch_size)); do
    number=$((number + 1))
    batch=("${commits[@]:offset:history_batch_size}")
    report="$evidence_directory/gitleaks-clean-$number.json"
    printf '[]\n' >"$report"
    printf 'Batch %d of %s: %d commits.\n' \
      "$number" "$history_scope" "${#batch[@]}"
    batch_status=0
    run_gitleaks "$repository_root" "$report" \
      "--no-walk=unsorted --diff-filter=tuxdb ${batch[*]}" || batch_status=$?
    if ((batch_status != 0)); then
      printf 'Batch %d of %s failed (exit %d); see %s.\n' \
        "$number" "$history_scope" "$batch_status" "$report" >&2
      if ((status == 0)); then status=$batch_status; fi
    fi
  done
  return "$status"
}

set +e
corepack pnpm audit --audit-level=high --json >"$dependency_report" 2>"$dependency_stderr"
dependency_status=$?

if [[ -n $history_commits ]]; then
  clean_report="$evidence_directory/gitleaks-clean-*.json"
  scan_commits "$history_commits"
else
  printf '[]\n' >"$clean_report"
  run_gitleaks "$repository_root" "$clean_report" "$history_options"
fi
clean_status=$?
set -e

negative_fixture="$work_directory/negative-fixture"
mkdir "$negative_fixture"
git -C "$negative_fixture" init --quiet
git -C "$negative_fixture" config user.name 'North Star security fixture'
git -C "$negative_fixture" config user.email 'security-fixture@example.invalid'

synthetic_prefix='NORTH_STAR_TEST_SECRET_'
synthetic_suffix='0123456789ABCDEF0123456789ABCDEF'
printf '%s%s\n' "$synthetic_prefix" "$synthetic_suffix" \
  >"$negative_fixture/credential.txt"
git -C "$negative_fixture" add credential.txt
git -C "$negative_fixture" commit --quiet --message 'plant synthetic secret fixture'

set +e
run_gitleaks \
  "$negative_fixture" \
  "$negative_report" \
  "" \
  --volume "$negative_fixture:$negative_fixture:ro"
negative_status=$?
set -e

negative_rule_detected=false
if grep --fixed-strings --quiet "\"RuleID\": \"$synthetic_rule_id\"" "$negative_report"; then
  negative_rule_detected=true
fi

printf '{\n  "dependencyAuditExitCode": %d,\n  "cleanSecretScanExitCode": %d,\n  "negativeSecretScanExitCode": %d,\n  "negativeRuleDetected": %s\n}\n' \
  "$dependency_status" \
  "$clean_status" \
  "$negative_status" \
  "$negative_rule_detected" \
  >"$summary_report"

gate_failed=false

if [[ $dependency_status -ne 0 ]]; then
  printf 'Dependency audit failed (exit %d); see %s.\n' \
    "$dependency_status" "$dependency_report" >&2
  gate_failed=true
fi

if [[ $clean_status -ne 0 ]]; then
  printf 'Clean-repository secret scan failed (exit %d); see %s.\n' \
    "$clean_status" "$clean_report" >&2
  gate_failed=true
fi

if [[ $negative_status -ne 1 || $negative_rule_detected != true ]]; then
  printf 'Negative secret fixture did not produce the required scanner finding; see %s.\n' \
    "$negative_report" >&2
  gate_failed=true
fi

if [[ $gate_failed == true ]]; then
  exit 1
fi

printf 'Security scans passed; evidence written to %s.\n' "$evidence_directory"
