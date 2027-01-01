#!/usr/bin/env bash
# Re-merge origin/main into a packet and run full CI on the published result.
set -euo pipefail

die() { echo "$*" >&2; exit 1; }

valid_target() {
  case $1 in ''|-*|main|HEAD|refs/*|gh-readonly-queue/*) return 1 ;; esac
  git check-ref-format "refs/heads/$1"
}

protected_path() {
  case ${1,,} in
    .github/*|scripts/*|package.json|*/check-*.*|apps/web/scripts/compile-*.ts) return 0 ;;
    *review*result*|*.result.txt|docs/execution/program-reviews/*|docs/execution/debates/*-verdict.md|docs/execution/review-log.md) return 0 ;;
    *) return 1 ;;
  esac
}

tier_line='^CI tier: ((quick|full) https://github\.com/(arpabove/arp|(AnserBeg|rainerp-com)/2rain-greenfield)/actions/runs/[1-9][0-9]*(/attempts/[1-9][0-9]*)?|pending (quick|full))$'

# CI-SMALL-CHANGES-1: final as it stands; there is no run to cite.
pull_request_line='^CI tier: pull request$'

replace_tier_line() {
  sed -E "s~$tier_line~CI tier: full $1~"
}

cleanup() {
  cd "$root"
  if [[ -e "$tmp/tree/.git" ]]; then git worktree remove --force "$tmp/tree" || return 1; fi
  rm -rf -- "$tmp"
}

validate_controls() {
  node --input-type=module -e '
    import { readFileSync } from "node:fs";
    import { pathToFileURL } from "node:url";
    const { loadManifests } = await import(pathToFileURL(process.argv[2]));
    const { entries, problems } = loadManifests(process.cwd());
    for (const { code, where, detail } of problems) {
      console.error(`${code}: ${where}: ${detail}`);
    }
    process.exitCode = Number(problems.length > 0);
    for (const { file, original, replacement, name } of entries) {
      const source = readFileSync(file, "utf8");
      if (source.replace(original, replacement) === source) {
        console.error(`EXPECTED_RED_NO_MUTATION: ${name}: replacement leaves ${file} unchanged`);
        process.exitCode = 1;
      }
    }
  ' remerge-packet "$root/test/helpers/expected-red.mjs"
}

# Keep the merge and both renumberers in one commit. A refusal discards all edits.
prepare_merge() {
  local before path status tool
  local -a conflicts counter_files=() registry_files=()
  git -c rerere.enabled=false -c merge.conflictStyle=diff3 merge --no-edit --no-commit --no-ff "$base" || {
    status=$?
    git diff --name-only --diff-filter=U -z > "$tmp/conflicts"
    [[ -s "$tmp/conflicts" ]] || exit "$status"
    mapfile -d '' -t conflicts < "$tmp/conflicts"
    for path in "${conflicts[@]}"; do
      if node "$root/scripts/remerge-counters.mjs" "$path"; then
        counter_files+=("$path")
      elif node "$root/scripts/remerge-registries.mjs" "$path"; then
        registry_files+=("$path")
      else
        git merge --abort
        printf 'CONFLICT'
        printf ' %q' "${conflicts[@]}"
        printf '\n'
        exit 10
      fi
    done
    git --literal-pathspecs add -- "${conflicts[@]}"
    if ((${#counter_files[@]})); then
      printf 'COUNTER MERGE'
      printf ' %q' "${counter_files[@]}"
      printf '\n'
    fi
    if ((${#registry_files[@]})); then
      printf 'REGISTRY UNION'
      printf ' %q' "${registry_files[@]}"
      printf '\n'
    fi
  }
  before=$(git write-tree)
  # The renumberers must not follow a packet symlink out of the detached tree.
  if git ls-tree -r "$before" | sed -n '/^120000 /p' | grep . >&2; then
    echo 'Renumbering a tree containing symlinks requires review.' >&2
    exit 11
  fi
  for tool in renumber-migrations renumber-rungs; do
    if node "$root/scripts/$tool.mjs" --base "$base" --branch "$published" > "$tmp/$tool"; then
      cat "$tmp/$tool"
    else
      status=$?
      cat "$tmp/$tool" >&2
      case $status in 2|3) exit 11 ;; *) exit "$status" ;; esac
    fi
  done
  git diff --name-only -z --no-renames "$before" > "$tmp/edits"
  while IFS= read -r -d '' path; do
    if protected_path "$path"; then
      echo "Renumbering requires a protected file: $path" >&2
      exit 11
    fi
  done < "$tmp/edits"

  # git mv has already staged renames. Stage just the remaining tracked rewrites.
  git diff --name-only -z > "$tmp/unstaged"
  if [[ -s "$tmp/unstaged" ]]; then
    git --literal-pathspecs add --pathspec-from-file="$tmp/unstaged" --pathspec-file-nul
  fi
  if git rev-parse -q --verify MERGE_HEAD >/dev/null || ! git diff --cached --quiet; then
    git commit -m "merge(main): re-merge $(git rev-parse --short "$base"); renumber migrations/rungs (remerge bot)" -m "Packet: ${branch##*/}"
  fi
  if grep -q '^renamed:' "$tmp/renumber-migrations" || grep -q '^moved:' "$tmp/renumber-rungs"; then
    # Validate against the local commit before publishing. The manifest loader
    # admits subjects and tests from HEAD, including migrations just renamed.
    validate_controls || exit 11
  fi
}

assert_remote_head() {
  local ref=$1 expected=$2 remote
  remote=$(git ls-remote --exit-code --heads origin "refs/heads/$ref")
  [[ ${remote%%$'\t'*} == "$expected" ]] || die "origin/$ref moved. Retry on its new head."
}

push_head() {
  assert_remote_head "$branch" "$published"
  git push --no-follow-tags origin "HEAD:refs/heads/$branch"
  published=$(git rev-parse HEAD)
}

dispatch() {
  local reply
  reply=$(gh workflow run "$@" -R "$repo")
  if [[ $reply =~ https://github\.com/[^[:space:]]+/actions/runs/([1-9][0-9]*) ]]; then
    run_id=${BASH_REMATCH[1]}
  else
    die "Dispatch did not return its run URL. Use a current gh CLI. Response: $reply"
  fi
  url="https://github.com/$repo/actions/runs/$run_id"
  echo "$url" >&2
}

wait_run() {
  local label=$1 workflow=$2 ref=$3 expected=${4:-}
  local state status conclusion actual_workflow event actual_ref sha title errors=0
  while :; do
    if state=$(gh api "repos/$repo/actions/runs/$run_id" \
      --jq '[.status, (.conclusion // "-"), .path, .event, .head_branch, .head_sha, .display_title] | @tsv'); then
      errors=0
      IFS=$'\t' read -r status conclusion actual_workflow event actual_ref sha title <<< "$state"
      [[ $actual_workflow == ".github/workflows/$workflow" && $event == workflow_dispatch && $actual_ref == "$ref" ]] ||
        die "$label run $url does not match $workflow on $ref"
      if [[ -n $expected && ( $sha != "$expected" || ( $workflow == ci.yml && $title != "CI full · $expected" ) ) ]]; then
        die "$label run $url did not test $expected"
      fi
      if [[ $status == completed ]]; then break; fi
      sleep 30
    else
      (( ++errors < 8 )) || die "Could not read $url"
      sleep 10
    fi
  done
  printf '%s %s %s\n' "$label" "$url" "$conclusion"
  [[ $conclusion == success ]] || exit 1
}

full_ci() {
  local reachability
  assert_remote_head "$branch" "$published"
  dispatch ci.yml --ref "$branch" -f tier=full -f "expected_head=$published"
  wait_run FULL ci.yml "$branch" "$published"
  reachability=$(gh api "repos/$repo/actions/runs/$run_id/jobs" --paginate \
    --jq ".jobs[] | select(.name == \"Executed-file reachability (full $published)\") | .conclusion")
  [[ $reachability == success ]] || die "Full reachability for $published did not pass in $url"
}

refresh_snapshots() {
  local merge path artifact="schema-snapshots-$published"
  # Compare against main for packet migrations, and against the last merge's
  # packet parent for inherited migrations. The latter also covers retries.
  merge=$(git rev-list --first-parent --merges -n 1 HEAD)
  if git diff --quiet "$base" HEAD -- db/migrations &&
     { [[ -z $merge ]] || git diff --quiet "$merge^1" "$merge" -- db/migrations; }; then
    return
  fi
  assert_remote_head "$branch" "$published"
  dispatch evidence.yml --ref "$branch" -f mode=snapshots -f "ref=$published"
  wait_run SNAPSHOTS evidence.yml "$branch" "$published"
  gh run download "$run_id" -R "$repo" -n "$artifact" -D "$tmp/artifact"
  for path in db/schema.snapshot.json test/postgres/fresh-tenant-full-replay-schema.snapshot.json; do
    [[ -f "$tmp/artifact/$path" && ! -L "$tmp/artifact/$path" && ! -L $path ]] ||
      die "Missing or invalid snapshot: $path"
    cp -- "$tmp/artifact/$path" "$path"
    git add -- "$path"
  done
  if ! git diff --cached --quiet; then
    git commit -m 'chore(db): regenerate re-merge schema snapshots' -m "Packet: ${branch##*/}"
    push_head
  fi
}

find_record() {
  record=$(node --input-type=module -e '
    import { pathToFileURL } from "node:url";
    const { packetRecord } = await import(pathToFileURL(process.argv[1]));
    console.log(packetRecord(process.cwd(), process.argv[2]) ?? "");
  ' "$root/scripts/packet-citation.mjs" "$branch")
  [[ -n $record && ! -L $record ]] && ! protected_path "$record" ||
    die "Expected a regular packet record for $branch"
  [[ $(grep -c '^CI tier:' "$record") == 1 ]] && grep -Eq -e "$tier_line" -e "$pull_request_line" "$record" ||
    die "Expected one CI tier declaration in $record"
}

update_record() {
  replace_tier_line "$url" < "$record" > "$tmp/record.md"
  cat "$tmp/record.md" > "$record"
  git add -- "$record"
  git commit -m 'docs(execution): cite the re-merge full' -m "Packet: ${branch##*/}"
  push_head
}

check_pr() {
  local current
  current=$(gh pr view "$pr" -R "$repo" --json headRefName,headRefOid,isCrossRepository,state,baseRefName \
    --jq 'select(.state == "OPEN" and (.isCrossRepository | not) and .baseRefName == "main") | [.headRefName,.headRefOid] | @tsv')
  [[ $current == "$branch"$'\t'"$published" ]] || die "PR #$pr no longer targets main from $branch at $published"
}

disable_hooks() {
  # Also covers Git invoked by child processes; preserve inherited config.
  export GIT_CONFIG_PARAMETERS="${GIT_CONFIG_PARAMETERS:+$GIT_CONFIG_PARAMETERS }'core.hooksPath'='/dev/null'"
}

main() {
  local usage='usage: scripts/remerge-packet.sh <packet-branch> [--pr <n>] [--requeue-ready]'
  local pr= script
  branch=
  while (($#)); do
    case $1 in
      --requeue-ready) ;; # Readiness is always reported after the final full.
      --pr)
        [[ -z $pr && ${2:-} =~ ^[1-9][0-9]*$ ]] || die "$usage"
        pr=$2
        shift ;;
      *) [[ -z $branch && $1 != -* ]] || die "$usage"; branch=$1 ;;
    esac
    shift
  done
  disable_hooks
  # Hooks may export checkout/index overrides. Select the installed tooling tree.
  unset GIT_DIR GIT_COMMON_DIR GIT_WORK_TREE GIT_INDEX_FILE
  script=$(realpath -- "${BASH_SOURCE[0]}")
  root=$(cd -- "$(dirname -- "$script")/.." && pwd -P)
  cd "$root"
  valid_target "$branch" || die "Invalid packet branch: $branch"
  repo=$(gh repo view "$(git remote get-url origin)" --json nameWithOwner --jq .nameWithOwner)
  [[ $repo == rainerp-com/2rain-greenfield ]] || die "Unexpected origin repository: $repo"
  git fetch --no-tags origin "refs/heads/main:refs/remotes/origin/main" "refs/heads/$branch:refs/remotes/origin/$branch"
  base=$(git rev-parse refs/remotes/origin/main)
  published=$(git rev-parse "refs/remotes/origin/$branch")
  if [[ -z $pr ]]; then
    pr=$(gh pr list -R "$repo" --state open --base main --head "$branch" --json number,isCrossRepository \
      --jq 'map(select(.isCrossRepository | not)) | if length == 1 then .[0].number else empty end')
    [[ $pr =~ ^[1-9][0-9]*$ ]] || die "Expected one open PR from $branch to main"
  fi
  check_pr
  node --input-type=module -e '
    import { pathToFileURL } from "node:url";
    const { gitPaths } = await import(pathToFileURL(process.argv[1]));
    for (const ref of process.argv.slice(2))
      gitPaths(process.cwd(), "ls-tree", "-rz", "--name-only", ref);
  ' "$root/scripts/renumber-shared.mjs" "$base" "$published" || exit 11
  tmp=$(mktemp -d -- "$(realpath "${TMPDIR:-/tmp}")/remerge-packet.XXXXXXXX")
  trap cleanup EXIT
  trap 'exit 129' HUP
  trap 'exit 130' INT
  trap 'exit 143' TERM
  git worktree add --detach "$tmp/tree" "$published"
  cd "$tmp/tree"
  prepare_merge
  find_record
  if [[ $(git rev-parse HEAD) != "$published" ]]; then push_head; fi
  refresh_snapshots
  full_ci
  if ! grep -Eq "$pull_request_line" "$record"; then
    update_record
    full_ci
  fi
  assert_remote_head "$branch" "$published"
  assert_remote_head main "$base"
  check_pr
  printf 'REQUEUE_READY %s\n' "$pr"
  printf '%s %s %s\n' "$branch" "$published" "$url"
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then main "$@"; fi
