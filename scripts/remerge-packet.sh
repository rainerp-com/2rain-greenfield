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
    *review*result*|*.result.txt|docs/execution/program-reviews/*|docs/execution/debates/*-verdict.md|docs/execution/review-log.md) return 0 ;;
    *) return 1 ;;
  esac
}

# The record gate accepts exactly one standalone URL, optionally for an attempt.
full_line='^CI tier: full https://github\.com/(AnserBeg|rainerp-com)/2rain-greenfield/actions/runs/[1-9][0-9]*(/attempts/[1-9][0-9]*)?$'

ci_line=${full_line/'CI tier: full'/'CI tier: (quick|full)'}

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
  local before path status moved=false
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
  # The renumberers scan and rewrite text files. Never follow a packet symlink
  # out of the detached worktree, or execute a renumberer supplied by the packet.
  if git ls-tree -r "$before" | sed -n '/^120000 /p' | grep . >&2; then
    echo 'Renumbering a tree containing symlinks requires review.' >&2
    exit 11
  fi
  local tool
  local -a args
  for tool in renumber-migrations renumber-rungs; do
    args=(--base origin/main)
    # On an already up-to-date branch there may be no prior merge into the packet.
    if [[ $tool == renumber-rungs ]]; then args+=(--branch "$published"); fi
    if node "$root/scripts/$tool.mjs" "${args[@]}" > "$tmp/$tool"; then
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
  if grep -q '^renamed:' "$tmp/renumber-migrations" || grep -q '^moved:' "$tmp/renumber-rungs"; then
    moved=true
    # Both renumberers rewrite the exact stems/declarations in the manifests.
    # The live-target test reads migrations and controls relative to cwd.
    node --experimental-strip-types --test "$root/test/architecture/expected-red-live-target.test.ts" || exit 11
  fi
  # git mv has already staged renames. Stage just the remaining tracked rewrites.
  git diff --name-only -z > "$tmp/unstaged"
  if [[ -s "$tmp/unstaged" ]]; then
    git --literal-pathspecs add --pathspec-from-file="$tmp/unstaged" --pathspec-file-nul
  fi
  if git rev-parse -q --verify MERGE_HEAD >/dev/null || ! git diff --cached --quiet; then
    git commit -m "merge(main): re-merge $(git rev-parse --short "$base"); renumber migrations/rungs (remerge bot)" -m "Packet: ${branch##*/}"
    if $moved; then
      # Validate all mutation subjects at the committed filenames before pushing.
      node --input-type=module -e '
        const { loadManifests } = await import(process.argv[1])
        const { problems } = loadManifests(process.cwd())
        for (const problem of problems) console.error(problem)
        process.exitCode = Number(problems.length > 0)
      ' "$root/test/helpers/expected-red.mjs" || exit 11
    fi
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

copy_snapshots() {
  local dir=$1 path
  gh run download "$run_id" -R "$repo" -n "$artifact" -D "$dir"
  while IFS= read -r path; do
    case $path in db/schema.snapshot.json|test/postgres/fresh-tenant-full-replay-schema.snapshot.json) ;; *) die "Unknown snapshot: $path" ;; esac
    [[ -f "$dir/$path" && ! -L "$dir/$path" && ! -L $path ]] || die "Missing or invalid snapshot: $path"
    cp -- "$dir/$path" "$path"
    git add -- "$path"
  done <<< "$paths"
}

refresh_snapshots() {
  local report paths run_id= state source=$published parent subject artifact
  # A citation or snapshot commit does not change the generator's inputs.
  # On retry, recover the evidence for the SHA actually dispatched.
  while [[ $(git rev-list --parents -1 "$source" | wc -w) == 2 ]]; do
    parent=$(git rev-parse "$source^")
    subject=$(git log -1 --format=%s "$source")
    if [[ $subject == 'chore(db): regenerate re-merge schema snapshots' ]]; then
      git diff --quiet "$parent" "$source" -- . ':(exclude)db/schema.snapshot.json' ':(exclude)test/postgres/fresh-tenant-full-replay-schema.snapshot.json' || break
    else
      git diff --quiet "$parent" "$source" -- . ':(exclude)docs/execution/packets/*.md' || break
    fi
    source=$parent
  done
  artifact="schema-snapshots-$source"
  report=$(sed -n 's/^regenerate \(.*\) from CI .*$/\1/p' "$tmp/renumber-migrations")
  if [[ -n $report ]]; then
    paths=${report// and /$'\n'}
  else
    # The CLI omits its regenerate line when migration names already follow main.
    # Also cover a retry after the merge was pushed but before snapshot download.
    if git diff --quiet "$base" HEAD -- db/migrations &&
       git diff --quiet "$source^1" "$source" -- db/migrations; then return; fi
    paths=$(cd "$root" && node --input-type=module -e 'import { SNAPSHOTS } from "./scripts/renumber-migrations.mjs"; console.log(SNAPSHOTS.join("\n"))')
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
  if [[ -z $run_id ]]; then dispatch evidence.yml --ref main -f mode=snapshots -f "ref=$source"; fi
  wait_run SNAPSHOTS
  copy_snapshots "$tmp/artifact"
  if [[ $source != "$published" ]] && ! git diff --cached --quiet; then
    # A snapshot change must be reproducible from its immediate parent.
    artifact="schema-snapshots-$published"
    dispatch evidence.yml --ref main -f mode=snapshots -f "ref=$published"
    wait_run SNAPSHOTS
    copy_snapshots "$tmp/current-artifact"
  fi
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
      grep -Eq "$ci_line" "$path" || continue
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
  local lines=()
  mapfile -t lines < <(grep -E "$full_line" "$record")
  (( ${#lines[@]} )) || return 0
  [[ $(grep -c '^CI tier:' "$record") == 1 ]] || die "Multiple CI declarations in $record"
  if [[ ${lines[0]} == "CI tier: full $url" ]]; then
    url=$(verify_full "$record")
    return
  fi
  replace_full_line "$url" < "$record" > "$tmp/record.md"
  cat "$tmp/record.md" > "$record"
  git add -- "$record"
  git commit -m 'docs(execution): cite the re-merge full' -m "Packet: ${branch##*/}"
  push_head
  # The citation-only commit is itself in the verified first-parent range.
  url=$(verify_full "$record")
}

verify_full() {
  node "$root/scripts/check-record-ci-tier.mjs" --remerge-full "$branch" "$published" "$@"
}

check_pr() {
  local current
  current=$(gh pr view "$pr" -R "$repo" --json headRefName,headRefOid,isCrossRepository,state,baseRefName \
    --jq 'select(.state == "OPEN" and (.isCrossRepository | not) and .baseRefName == "main") | [.headRefName,.headRefOid] | @tsv')
  [[ $current == "$branch"$'\t'"$published" ]] || die "PR #$pr no longer targets main from $branch at $published"
}

main() {
  local usage='usage: scripts/remerge-packet.sh <packet-branch> [--pr <n>] [--requeue-ready]'
  local pr= ready=false
  branch=
  while (($#)); do
    case $1 in
      --requeue-ready) ready=true ;;
      --pr)
        [[ -z $pr && ${2:-} =~ ^[1-9][0-9]*$ ]] || die "$usage"
        pr=$2
        shift ;;
      *) [[ -z $branch && $1 != -* ]] || die "$usage"; branch=$1 ;;
    esac
    shift
  done
  valid_target "$branch" || die "Invalid packet branch: $branch"
  root=$(git rev-parse --show-toplevel)
  # Hooks may export checkout/index overrides. Let each worktree select its own.
  unset GIT_DIR GIT_COMMON_DIR GIT_WORK_TREE GIT_INDEX_FILE
  cd "$root"
  repo=$(gh repo view "$(git remote get-url origin)" --json nameWithOwner --jq .nameWithOwner)
  [[ $repo == rainerp-com/2rain-greenfield ]] || die "Unexpected origin repository: $repo"
  git fetch --no-tags origin "refs/heads/main:refs/remotes/origin/main" "refs/heads/$branch:refs/remotes/origin/$branch"
  base=$(git rev-parse refs/remotes/origin/main)
  published=$(git rev-parse "refs/remotes/origin/$branch")
  if $ready && [[ -z $pr ]]; then
    pr=$(gh pr list -R "$repo" --state open --base main --head "$branch" --json number,isCrossRepository \
      --jq 'map(select(.isCrossRepository | not)) | if length == 1 then .[0].number else empty end')
    [[ -n $pr ]] || die "Expected one open PR from $branch to main"
  fi
  if [[ -n $pr ]]; then check_pr; fi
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
    refresh_snapshots
    # The artifact may have changed HEAD, or a full may have started during regeneration.
    locate_full
  fi
  if [[ -n $run_id && $full_result == pending ]]; then
    full_ci
    url=$(verify_full)
  elif url=$(verify_full); then
    printf 'FULL %s success\n' "$url"
  else
    # An exact run with insufficient evidence cannot certify a retry.
    run_id=
    full_ci
    url=$(verify_full)
  fi
  update_record
  assert_remote_head "$published"
  if $ready; then
    check_pr
    [[ -n $record ]] && ! grep -Eq '^CI tier: pending ' "$record" || die "Queue requires a packet record with a run URL"
    [[ $(grep -c '^CI tier:' "$record") == 1 ]] && grep -Eq "$ci_line" "$record" || die "Queue requires exactly one CI citation"
    local remote_main
    remote_main=$(git ls-remote --exit-code --heads origin refs/heads/main)
    [[ ${remote_main%%$'\t'*} == "$base" ]] || die 'Main advanced during the re-merge. Retry.'
    printf 'REQUEUE_READY %s\n' "$pr"
  fi
  printf '%s %s %s\n' "$branch" "$published" "$url"
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then main "$@"; fi
