#!/usr/bin/env bash
# Re-merge origin/main into a packet, then obtain full CI on its published head.
set -euo pipefail

die() { echo "$*" >&2; exit 1; }

valid_target() {
  case $1 in ''|-*|main|HEAD|refs/*|gh-readonly-queue/*) return 1 ;; esac
  git check-ref-format "refs/heads/$1"
}

protected_path() {
  case ${1,,} in
    .github/*|scripts/*|*/check-*.*|apps/web/scripts/compile-*.ts) return 0 ;;
    *review*result*|*.result.txt|docs/execution/program-reviews/*|docs/execution/review-log.md) return 0 ;;
    *) return 1 ;;
  esac
}

# The record gate accepts exactly one standalone URL, optionally for an attempt.
full_line='^CI tier: full https://github\.com/(AnserBeg|rainerp-com)/2rain-greenfield/actions/runs/[1-9][0-9]*(/attempts/[1-9][0-9]*)?$'

replace_full_line() {
  sed -E "s~$full_line~CI tier: full $1~"
}

cleanup() {
  cd "$root"
  if [[ -e "$tmp/tree/.git" ]]; then git worktree remove --force "$tmp/tree" || return 1; fi
  rm -rf -- "$tmp"
}

# Keep the merge and both renumberers in one commit. A refusal discards all edits.
prepare_merge() {
  local before path status
  git -c rerere.enabled=false merge --no-edit --no-commit --no-ff "$base" || {
    status=$?
    git diff --name-only --diff-filter=U -z > "$tmp/conflicts"
    [[ -s "$tmp/conflicts" ]] || exit "$status"
    mapfile -d '' -t conflicts < "$tmp/conflicts"
    git merge --abort
    printf 'CONFLICT'
    printf ' %q' "${conflicts[@]}"
    printf '\n'
    exit 10
  }
  before=$(git write-tree)
  local tool
  local -a args
  for tool in renumber-migrations renumber-rungs; do
    args=(--base origin/main)
    # On an already up-to-date branch there may be no prior merge into the packet.
    if [[ $tool == renumber-rungs ]]; then args+=(--branch "$published"); fi
    if node "scripts/$tool.mjs" "${args[@]}" > "$tmp/$tool"; then
      cat "$tmp/$tool"
    else
      status=$?
      cat "$tmp/$tool" >&2
      case $status in 2|3) exit 11 ;; *) exit "$status" ;; esac
    fi
  done
  [[ $(git rev-parse refs/remotes/origin/main) == "$base" ]] || die 'origin/main changed during renumbering. Retry.'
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
    push_head
  fi
}

assert_remote_head() {
  local remote
  remote=$(git ls-remote --exit-code --heads origin "refs/heads/$branch")
  [[ ${remote%%$'\t'*} == "$1" ]] || die "origin/$branch moved. Retry on its new head."
}

push_head() {
  assert_remote_head "$published"
  git push --no-follow-tags origin "HEAD:refs/heads/$branch"
  published=$(git rev-parse HEAD)
}

dispatch() {
  local reply
  reply=$(gh workflow run "$@" -R "$repo")
  if [[ $reply =~ https://github\.com/[^[:space:]]+/actions/runs/([0-9]+) ]]; then
    run_id=${BASH_REMATCH[1]}
  else
    die "Dispatch did not return its run URL. Use a current gh CLI. Response: $reply"
  fi
  echo "$reply" >&2
}

# Keep one read per poll. The placeholder keeps an empty conclusion in its TSV column.
run_state() {
  gh api "repos/$repo/actions/runs/$1" \
    --jq '[.status, (.conclusion // "-"), .path, .event, .head_branch, .head_sha, .display_title] | @tsv'
}

full_binding() {
  printf '.github/workflows/ci.yml\tworkflow_dispatch\t%s\t%s\tCI full · %s' "$1" "$2" "$2"
}

wait_run() {
  local label=$1 state status conclusion binding errors=0
  while :; do
    if state=$(run_state "$run_id"); then
      errors=0
      IFS=$'\t' read -r status conclusion binding <<< "$state"
      if [[ $label == FULL && $binding != "$(full_binding "$branch" "$published")" ]]; then
        die "Full run $run_id does not match $branch at $published"
      fi
      if [[ $status == completed ]]; then break; fi
      sleep 30
    else
      (( ++errors < 8 )) || die "Could not read run $run_id"
      sleep 10
    fi
  done
  url="https://github.com/$repo/actions/runs/$run_id"
  printf '%s %s %s\n' "$label" "$url" "$conclusion"
  [[ $conclusion == success ]] || exit 1
}

# Reuse the latest full for this exact tip. A newer red supersedes an older green.
locate_full() {
  local latest
  latest=$(gh run list -R "$repo" --workflow ci.yml --branch "$branch" --event workflow_dispatch \
    --commit "$published" --limit 100 --json displayTitle,databaseId,status,conclusion \
    --jq "map(select(.displayTitle == \"CI full · $published\")) | first // empty |
          [.databaseId, (if .status == \"completed\" then .conclusion else \"pending\" end)] | @tsv")
  IFS=$'\t' read -r run_id full_result <<< "$latest"
  case $full_result in success|pending) ;; *) run_id= ;; esac
}

full_ci() {
  if [[ -z $run_id ]]; then
    assert_remote_head "$published"
    dispatch ci.yml --ref "$branch" -f tier=full -f "expected_head=$published"
  fi
  wait_run FULL
}

refresh_snapshots() {
  local report paths path run_id= state artifact="schema-snapshots-$published"
  report=$(sed -n 's/^regenerate \(.*\) from CI .*$/\1/p' "$tmp/renumber-migrations")
  if [[ -n $report ]]; then
    paths=${report// and /$'\n'}
  else
    # The CLI omits its regenerate line when migration names already follow main.
    # Also cover a retry after the merge was pushed but before snapshot download.
    if git diff --quiet "$base" HEAD -- db/migrations &&
       git diff --quiet HEAD^1 HEAD -- db/migrations; then return; fi
    paths=$(node --input-type=module -e 'import { SNAPSHOTS } from "./scripts/renumber-migrations.mjs"; console.log(SNAPSHOTS.join("\n"))')
  fi
  # A retry can resume a finished evidence dispatch even before full CI finishes.
  if [[ $initial == "$published" ]]; then
    run_id=$(gh api --method GET "repos/$repo/actions/artifacts" -f "name=$artifact" \
      --jq '.artifacts | map(select(.expired == false and .workflow_run.head_branch == "main")) | first // empty | .workflow_run.id')
    if [[ -n $run_id ]]; then
      state=$(run_state "$run_id")
      if [[ $state != $'completed\tsuccess\t.github/workflows/evidence.yml\tworkflow_dispatch\tmain\t'* ]]; then run_id=; fi
    fi
  fi
  if [[ -z $run_id ]]; then dispatch evidence.yml --ref main -f mode=snapshots -f "ref=$published"; fi
  wait_run SNAPSHOTS
  gh run download "$run_id" -R "$repo" -n "$artifact" -D "$tmp/artifact"
  while IFS= read -r path; do
    case $path in db/schema.snapshot.json|test/postgres/fresh-tenant-full-replay-schema.snapshot.json) ;; *) die "Unknown snapshot: $path" ;; esac
    [[ -f "$tmp/artifact/$path" && ! -L "$tmp/artifact/$path" && ! -L $path ]] || die "Missing or invalid snapshot: $path"
    cp -- "$tmp/artifact/$path" "$path"
    git add -- "$path"
  done <<< "$paths"
  if ! git diff --cached --quiet; then
    git commit -m 'chore(db): regenerate re-merge schema snapshots' -m "Packet: ${branch##*/}"
    push_head
  fi
}

find_record() {
  local dir=docs/execution/packets canonical path
  canonical="$dir/${branch##*/}.md"
  record=
  if [[ $branch == "packet/${branch##*/}" && -f $canonical ]]; then
    record=$canonical
  else
    # Some packet IDs differ from their branch suffix. Match a whole branch name.
    local matches=()
    # Git ref names cannot contain a backslash, so \Q...\E quotes the whole input.
    git grep -l -z -P -e "(?<![\w./+-])\Q$branch\E(?![\w/+-]|\.[\w/+-])" -- "$dir/*.md" > "$tmp/records" || [[ $? == 1 ]]
    while IFS= read -r -d '' path; do
      grep -Eq "$full_line" "$path" || continue
      matches+=("$path")
    done < "$tmp/records"
    (( ${#matches[@]} <= 1 )) || die "Ambiguous packet record for $branch: ${matches[*]}"
    record=${matches[0]:-}
  fi
}

update_record() {
  find_record
  [[ -n $record ]] || return 0
  [[ ! -L $record ]] && ! protected_path "$record" || die "Protected record path: $record"
  local lines=() cited state
  mapfile -t lines < <(grep -E "$full_line" "$record")
  (( ${#lines[@]} )) || return 0
  (( ${#lines[@]} == 1 )) || die "Multiple full citations in $record"
  [[ ${lines[0]} != "CI tier: full $url" ]] || return 0
  # A citation commit points to the preceding full. Its own full cannot be
  # cited in its contents without changing its SHA again.
  if [[ $(git log -1 --format=%s) == 'docs(execution): cite the re-merge full' &&
        $(git diff --name-only HEAD^ HEAD) == "$record" ]]; then
    cited=${lines[0]%%/attempts/*}
    state=$(run_state "${cited##*/}")
    if [[ $state == $'completed\tsuccess\t'"$(full_binding "$branch" "$(git rev-parse HEAD^)")" ]]; then return 0; fi
  fi
  replace_full_line "$url" < "$record" > "$tmp/record.md"
  cat "$tmp/record.md" > "$record"
  git add -- "$record"
  git commit -m 'docs(execution): cite the re-merge full' -m "Packet: ${branch##*/}"
  push_head
  locate_full
  full_ci
}

main() {
  if ! { [[ $# == 1 ]] || [[ $# == 3 && $2 == --pr && $3 =~ ^[1-9][0-9]*$ ]]; }; then
    die 'usage: scripts/remerge-packet.sh <packet-branch> [--pr <n>]'
  fi
  branch=$1
  valid_target "$branch" || die "Invalid packet branch: $branch"
  root=$(git rev-parse --show-toplevel)
  # Hooks may export checkout/index overrides. Let each worktree select its own.
  unset GIT_DIR GIT_COMMON_DIR GIT_WORK_TREE GIT_INDEX_FILE
  cd "$root"
  repo=$(gh repo view "$(git remote get-url origin)" --json nameWithOwner --jq .nameWithOwner)
  if [[ $# == 3 ]]; then
    local pr_branch
    pr_branch=$(gh pr view "$3" -R "$repo" --json headRefName,isCrossRepository,state --jq 'select(.state == "OPEN" and (.isCrossRepository | not)) | .headRefName')
    [[ $pr_branch == "$branch" ]] || die "PR #$3 does not have $repo:$branch as its open head"
  fi
  git fetch --no-tags origin "refs/heads/main:refs/remotes/origin/main" "refs/heads/$branch:refs/remotes/origin/$branch"
  base=$(git rev-parse refs/remotes/origin/main)
  published=$(git rev-parse "refs/remotes/origin/$branch")
  local initial=$published
  tmp=$(mktemp -d -- "$(realpath "${TMPDIR:-/tmp}")/remerge-packet.XXXXXXXX")
  trap cleanup EXIT
  trap 'exit 129' HUP
  trap 'exit 130' INT
  trap 'exit 143' TERM
  git worktree add --detach "$tmp/tree" "$published"
  cd "$tmp/tree"
  prepare_merge
  # An unchanged, already green tip needs no additional snapshot or CI dispatch.
  # An automatic full may already be running after a push. It cannot establish
  # that snapshots are current until it succeeds.
  locate_full
  if [[ $published != "$initial" || $full_result != success ]]; then
    local before_snapshots=$published
    refresh_snapshots
    if [[ $published != "$before_snapshots" ]]; then locate_full; fi
  fi
  full_ci
  update_record
  assert_remote_head "$published"
  printf '%s %s %s\n' "$branch" "$published" "$url"
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then main "$@"; fi
