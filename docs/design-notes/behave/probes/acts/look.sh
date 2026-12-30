#!/bin/bash
# look.sh <act.json>: the functions it reaches, then what is left and every must
cd "$(git rev-parse --show-toplevel)"; r=docs/design-notes/behave/refusals.mjs; a=$PWD/docs/design-notes/behave/probes/acts/$1
(node $r $a --functions | grep -v '^$' | awk '{print $1, $2}' | sed 's#packages/postgres-provider/src/##; s#north_star_internal#nsi#' | paste -sd';' | fold -w 4000) & (node $r $a > /tmp/$1.out); wait
grep -E '^\?|^must' /tmp/$1.out | sed 's#packages/postgres-provider/src/##; s#north_star_internal#nsi#g' | cut -c1-230; grep -A6 'refusals in' /tmp/$1.out
