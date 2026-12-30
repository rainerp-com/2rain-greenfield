Verdict: ACCEPT
8cfe3c5874fa44ca3e0fb7f43b34210c7f2e45ab

Difference read: 762e7be435..8cfe3c5874, by git only, nothing run. It covers slice 2 of BOOKS-START-1, together with the earlier reads.

## Musts
None.

## The last must: cured
- `heldBackNow` (`ready-set-run.ts:1331`) skips the question only while something of the run stands AND the list the set begins is known to have a row. Empty, unreadable or not allowed: it asks. Both places use it, the review (`:955`) and "Go on" (`:1238`). No set is named in it.
- A set without `unless` was never asked before either (`heldBack` gives null there), so nothing is lost for it.
- `hasRow` has three answers now. `hasNone` keeps its old meaning: only a sure "no row" is none.
- Tests: half taken back, one paper issued, put back: 422 and no first day; the yes to putting back cut off, paper issued, "Go on": 409. In both the rest can still be taken back. The control puts the old question back and names both cases.
- The record names the refusal that is new and live from the same day.

## For the joiner
As in the last two reads. The owner's yes to the changed live functions comes before the join.
