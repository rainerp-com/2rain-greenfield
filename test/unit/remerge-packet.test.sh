#!/usr/bin/env bash
# Pure helper checks. Run with bash test/unit/remerge-packet.test.sh.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/../../scripts/remerge-packet.sh"

for target in packet/EXAMPLE tooling/remerge-bot-demo; do
  valid_target "$target" || die "Rejected valid branch $target"
done
for target in '' main HEAD refs/heads/main gh-readonly-queue/main/pr-1 ':main' '-d' 'packet/foo..bar'; do
  if valid_target "$target"; then die "Accepted invalid branch $target"; fi
done

for path in scripts/check-records.sh .github/scripts/ci-gate.mjs EXAMPLE-review.result.txt docs/execution/debates/example-verdict.md; do
  protected_path "$path" || die "Allowed a rewrite of $path"
done
if protected_path db/migrations/0001_demo.sql; then die 'Rejected migration path'; fi

new=https://github.com/rainerp-com/2rain-greenfield/actions/runs/99
old=https://github.com/AnserBeg/2rain-greenfield/actions/runs/10
text="CI tier: quick $old
CI tier: full $old/attempts/2
- CI tier: full $old
CI tier: full $old (older result)
CI tier: full $old/typo"
expected=${text/"CI tier: full $old/attempts/2"/"CI tier: full $new"}
actual=$(replace_full_line "$new" <<< "$text")
[[ $actual == "$expected" ]] || die 'Changed something besides the standalone full citation'
[[ $(replace_full_line "$new" <<< "$actual") == "$actual" ]] || die 'Second citation edit changed the record'
echo 'remerge-packet helpers passed'

# Observe Git's effective hook policy in the detached tree and in a child.
(
  scratch=$(mktemp -d)
  trap 'rm -rf -- "$scratch"' EXIT
  git init -q -b main "$scratch/repo"
  cd "$scratch/repo"
  git config user.email fixture@example.invalid
  git config user.name fixture
  mkdir callbacks
  cat > callbacks/post-checkout <<'HOOK'
#!/bin/sh
echo invoked >> "$HOOK_PROBE"
HOOK
  cp callbacks/post-checkout callbacks/post-commit
  chmod +x callbacks/post-*
  git add -- callbacks
  git commit -qm fixture
  git config core.hooksPath callbacks
  export HOOK_PROBE="$scratch/observed"
  git checkout -qb packet
  [[ -s $HOOK_PROBE ]] || die 'Checkout did not observe the configured hook'
  rm "$HOOK_PROBE"
  git clone -q --bare . "$scratch/origin.git"
  git remote add origin "$scratch/origin.git"
  # Exercise main's actual detached checkout and cleanup. Stop at the CI lookup.
  gh() { [[ $1 == repo && $2 == view ]] || return 1; echo rainerp-com/2rain-greenfield; }
  prepare_merge() { bash -ec 'git commit --allow-empty -qm renumber'; }
  locate_full() { exit 42; }
  export TMPDIR="$scratch"
  set +e
  (set -e; main packet)
  status=$?
  set -e
  [[ $status == 42 ]] || die "Bot did not reach CI lookup: $status"
  [[ ! -e $HOOK_PROBE ]] || die 'A detached-worktree operation invoked a configured hook'
)
