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
grep -Eq "$ci_line" <<< "CI tier: quick $old" || die 'Lost quick-record discovery'
actual=$(replace_full_line "$new" <<< "$text")
[[ $actual == "$expected" ]] || die 'Changed something besides the standalone full citation'
[[ $(replace_full_line "$new" <<< "$actual") == "$actual" ]] || die 'Second citation edit changed the record'
echo 'remerge-packet helpers passed'
