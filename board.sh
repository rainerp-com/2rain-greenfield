#!/bin/bash
# board.sh: the team's shared board. Every member may use every command on every note.
#   export BOARD_ME=<your work ID>      (run it inside your checkout of the repository)
#   list [kind]                 titles of all notes, newest last      show <note>...   whole notes
#   search <words>              notes holding all the words
#   claim <work> < text         take a piece of work; refused if somebody has it
#   post <kind> <slug> < text   kind: finding | agreement | open | done | owner
#   edit <note> < text          put a note right, whoever wrote it    delete <note>
#   recruit <ID> [branch] < handoff    a new member, equal to you
#   wake <ID> < why             a member who waits, or who ended with work left
#   wait <minutes> [words]      sleeps until somebody wakes you, a changed note holds the words, or the time is over (at most 9 at once)
#   desk <slug> < text          what only the desk can press: open a pull request, merge, tests on GitHub
#   retire < text               your claims are let go, your last word stays
set -euo pipefail
B=claude/board; ME=${BOARD_ME:?export BOARD_ME=<your work ID> first}; R=${BOARD_REMOTE:-origin}
slug(){ [[ $1 =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$ ]] || { echo "a name: letters, numbers, . _ - only"; exit 2; }; }
slug "$ME"; TOP=$(git rev-parse --git-common-dir); TOP=$(cd "$TOP" && pwd); D=$TOP/team-board-$ME-$$; V=refs/team-board/$ME-$$
trap 'rm -f "$D.index" "$D.index.lock"; git update-ref -d "$V" 2>/dev/null || true' EXIT
fresh(){ local i; for i in 1 2 3 4; do git fetch -q "$R" "+refs/heads/$B:$V" 2>/dev/null && return 0; sleep $((i*3)); done; echo "the board cannot be reached"; exit 3; }
put(){ # put <message> <function that changes the files>: again on top of the newest state until it is in
  local m=$1 i c; shift
  for i in $(seq 1 12); do fresh; local base; base=$(git rev-parse "$V")
    export GIT_INDEX_FILE=$D.index; rm -f "$GIT_INDEX_FILE"; git read-tree "$base"; "$@"
    c=$(printf '%s: %s\n' "$ME" "$m" | git commit-tree "$(git write-tree)" -p "$base"); unset GIT_INDEX_FILE
    git push -q "$R" "$c:refs/heads/$B" 2>/dev/null && { echo "on the board: $m"; return 0; }; sleep $((RANDOM%4+1)); done
  echo "NOT on the board after 12 tries: $m"; exit 3; }
has(){ git cat-file -e "$V:$1" 2>/dev/null; }
text(){ T=$(cat); [ -n "$T" ] || { echo "write the text on standard input"; exit 2; }
  if grep -qEi 'ghp_|github_pat|sk-ant|BEGIN .*PRIVATE|@gmail' <<<"$T"; then echo "REFUSED: looks like a key or a private address; the board is public"; exit 2; fi; }
add(){ git update-index --add --cacheinfo "100644,$(printf '%s\n' "$2" | git hash-object -w --stdin),$1"; }
drop(){ git update-index --force-remove "$1"; }
sign(){ printf 'by %s, %s\n\n%s' "$ME" "$(date -u +%Y-%m-%dT%H:%MZ)" "$T"; }
new(){ if has "$1"; then echo "TAKEN, read it first: $1"; git show "$V:$1" | head -5; exit 4; fi; add "$1" "$N"; }
over(){ has "$1" || { echo "no such note: $1"; exit 4; }; add "$1" "$N"; }
set_(){ add "$1" "$N"; }
gone(){ has "$1" || { echo "no such note: $1"; exit 4; }; drop "$1"; }
names(){ git ls-tree -r --name-only "$V" -- notes desk members | grep -E "${1:-.}" || true; }
leave(){ local f; for f in $(names '^notes/claim-'); do git show "$V:$f" | head -1 | grep -q "^by $ME," && drop "$f"; done; add "members/$ME.md" "$N"; }
c=${1:-list}; shift || true
case $c in
list) fresh; for f in $(names "${1:-.}"); do printf '%-52s %s\n' "$f" "$(git show "$V:$f" | sed -n '3p' | cut -c1-110)"; done;;
show) fresh; for f; do echo "=== $f"; git show "$V:${f}"; done;;
search) fresh; for f in $(names); do t=$(git show "$V:$f"); ok=1; for w; do grep -qiF -- "$w" <<<"$f $t" || { ok=0; break; }; done; [ $ok = 1 ] && { echo "=== $f"; echo "$t"; }; done; true;;
claim) slug "$1"; text; N=$(sign); put "claim $1" new "notes/claim-$1.md";;
post) case $1 in finding|agreement|open|done|owner) ;; *) echo "kind: finding agreement open done owner"; exit 2;; esac; slug "$2"; text; N=$(sign); put "$1 $2" new "notes/$1-$2.md";;
edit) text; N=$(sign); put "edit $1" over "$1";;
delete) put "delete $1" gone "$1";;
recruit) slug "$1"; text; N="$(sign)"$'\n\n'"branch: ${2:-packet/$1}"; put "recruit $1" new "desk/recruit-$1.md";;
wake) slug "$1"; text; N=$(sign); put "wake $1" set_ "desk/wake-$1.md";;
desk) slug "$1"; text; N=$(sign); put "desk $1" new "desk/ask-$1.md";;
retire) text; N=$(sign); put "retire" leave;;
wait) fresh; m=$1; [ "$m" -le 9 ] || m=9; w=${2:-}; was=$(git rev-parse "$V"); end=$((SECONDS+m*60))
  while [ $SECONDS -lt $end ]; do sleep 20; fresh; if has "desk/wake-$ME.md"; then git show "$V:desk/wake-$ME.md"; put "awake" gone "desk/wake-$ME.md"; exit 0; fi
    if [ -n "$w" ] && ch=$(git diff --name-only "$was" "$V" -- notes) && [ -n "$ch" ]; then for f in $ch; do has "$f" && git show "$V:$f" | grep -qiF -- "$w" && { echo "=== $f"; git show "$V:$f"; exit 0; }; done; fi; done; echo "time over, nobody called";;
*) sed -n '2,15p' "$0";;
esac
