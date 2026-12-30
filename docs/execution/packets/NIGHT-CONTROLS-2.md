# NIGHT-CONTROLS-2 — the red controls of main after batches 290 and 291

Status: BUILT
CI tier: pull request

Branch from `main` f8fca1f721. Tests and evidence only, no program file changed. RULE ZERO: no screen, nothing to ask. The program was right in every case.

- **1 `b290-busy-is-no-refusal`: the test could not see it, whatever the clock.** With the mutation the press answered after 4.17 s "Somebody else is changing the same record", and the lock was let go after 6.17 s. A pull sets its frame itself, so the frame is held before anything is filled in; a busy record is then handed on without the changed line being asked (`fill.made` is false). The line decides only when one value was filled in and the next one meets the busy record. Now the test has that case: a site set later fills in the crew of a draw, then its frame, which somebody else has. With the mutation the press says "changed" and the draw is saved without its frame. The other person keeps the lock until both presses have answered, so no clock decides. The old case (the pull) stays. The control now declares that answer; red and restored ten times out of ten.
- **2 `old-formula-keeps-its-value`:** declared is now a figure where "absent" stood, in both shapes in which Node writes a difference (one line for short values, `+` and `-` for longer ones). An error, or "absent" for a figure, does not fit it. It differs from commit to commit rather than by machine: the test deals its numbers out in turn over every formula found in the repository, so a formula written anywhere changes what the first difference is. Here it said the same as on GitHub, `'0 0' !== 'absent'`.
- **3 `sets-own-goods-beside-parts`:** the fifth test goes red by the claim: the line counts as its own goods again beside its parts, so the second Take is not refused. Declared with that answer.
- **4 `totals-rule-lock`:** three more go red by the claim, not one (the runner names only the first). Busy record: not held first, the draw is saved without its frame. The two "waits its turn" cases: both people get the last of it. "A link set later" showed it only in some of its rounds; it now has the slowed save that the case after it had, so two people always meet.
- **5 `en-tried-is-ordered` (note of batch 291):** two more go red by the claim, not one. "Why there is no list" ends with 80 EA for 20 EA; "who may not open the items" finds no row left to take over, because the tried number counts already. That test now says what it read when it fails, so the control can declare it. Behind that stood a third fault: in "a role that a price is hidden from" the way back gave free a field that was never hidden, and that refusal was told in place of the failure. It now undoes only what was done.
- **6 `kinds-no-second-writer` (note):** its declared word is now `NNNN_stock_holds.sql`, any number, so the next renumbering does not break it. A search of the declared words, test names and patterns of all 759 manifests for a migration under a number it no longer has found no other (`0042_x.sql` of CI-8 is made up by its test).

**Gates, in the sandbox on PostgreSQL 16.** Red and restored by the runner: the six above, and every other control of the two changed test files: `totals-rule-end-of-press`, `totals-rule-notes-go-back`, `b291-name-of-a-thing-not-to-be-read`, `en-asked-price-told`, `en-refusal-names-what-is-hidden`. `totals-rule-press` green more than ten times, `expected-need-what-if`, `line-stock-sets-later` and `formula-before-after` three times or more (the runner's restored runs counted). `check-expected-red.sh`, types (both projects), eslint, prettier: green.

**Not run:** the whole suite.

**For the orchestrator:** 31 controls of the run on f8fca1f72 were still waiting at the last note.
