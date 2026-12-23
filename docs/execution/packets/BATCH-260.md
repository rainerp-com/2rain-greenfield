# BATCH-260 — totals that stay, one door for a move, the stages that are billed

Status: IN PROGRESS (three pieces joined and green in the first lane at ac019821d; a second lane joins more and runs the gates again)
CI tier: pending full
Branch `packet/BATCH-260` from `origin/packet/BATCH-259` `eb86cf374`, merged again at `9a92a6bd8`, and at `a5ee243ea` (BUILT) by the second lane. Integrator lane: no new feature. Critical by content: totals (money), what an approval covers, what is billed, which duplicate may be merged away. No migration, permission, role, grant, change kind, dependency or AI exception. Stops: none.

## Merges, each its own commit
1. TOTALS-KEPT-1 `41dcffd8d`. 2. ONE-DOOR-1 `d391197d1`. 3. BILL-LINES-STAGE-1 `b0b75501c`. RETURN-CREDIT-1 with BILL-TAKEN-1, INVOICE-WORDS-1, FREIGHT-COST-1, SERVICE-DUE-1 and PART-FOR-JOB-1 have no JOIN NOW line: a later lane goes on from this tip.

## Numbers
- **Migrations.** None. The highest stays 0259; both schema pictures are batch 259's, unchanged; no function is restated here. Next free: 0260.
- **Readers.** LINKED_STEP_APPROVAL_OPERATION is **173**, final: above 259's highest of every family (surface 172, operation 163, query 22). TOTALS-KEPT-1 and BILL-LINES-STAGE-1 bring none. Every number of the tree from 140 on, listed once: 140 to 163, 165, 172, 173, each held by one name. What joins later takes 174 or higher in both families.
- **Shards.** 269; 268 and 269 are new; two GitHub jobs of 135 and 134. `totals-kept` alone in 269 (440 s), `approved-linked-step` and `owner-clicks-bill-stages` in 268 (400 s), `bill-stages` in 267 (290 s), `merge-running-time` in 234 (455 s). No shard passes the budget of `test-reachability`.
- Tables 325, CLASSIFIED 1727: unchanged.

## Binding notes, answered
- **TOTALS-KEPT-1.** RETURN-CREDIT-1's `generatedTarget` row and FREIGHT-COST-1's two `none` rows are for the join of those pieces; the narrowed ledger rows stand. ONE-DOOR-1 still refreshes stored totals after its shared write (`record-move-after.ts`, first of its order). Two tests added: a line of the very receipt that is being posted is edited at the same moment on a second connection (`totals-kept`); a duplicate under a total is merged, waits for the lock of its order, and leaves the total (`filtered-aggregates`). A line of a document cannot be merged at all: refused, and the stored total stays (`universal-calculations-2`).
- **ONE-DOOR-1.** On Record approvals both stand: which record a merged one leads to, and what the step does. The notes on BOOKING-EDGES-1, GREEN-TAG-1 and FACTS-1 belong to batch 261.
- **BILL-LINES-STAGE-1.** Its two small words are put right: a record that only has to be moved is named before the press of "Collect"; a cancelled record whose only line was taken off reads that nothing is left to issue, bill by hand. `earlyNotice` and its own words both stand on the confirmation. "Cancel and Bill lines at the same moment" ran again on ONE-DOOR-1's writer (test in `bill-stages`). Its notes on RETURN-CREDIT-1 and INVOICE-WORDS-1 wait for those.
- **BLOCK-GAPS-1.** Approvals + linked steps is now "together"; the limits of eight more pairs are corrected, and so is `BLOCK-GAPS.md`.
- **From batch 259's join review.** A contract that was billed too much and then cancelled no longer merges away in silence: with an issued charge that stands, the same question is asked without the stage, and a credit still owed blocks. A billing limit that cannot be read stays "unknown" and blocks. The small point is real in the engine, though no form makes such a rule: a fixed or metered amount beside the time of one price rule now makes the answer "unknown", with the refusal's own sentence.

## Found at the join, silent in git
- **A cancelled record would have blocked the merge of its customer for ever.** MERGE-RECORDS-1 counts lines and hours a button can still bill; BILL-LINES-STAGE-1 says that a cancelled record is never billed. The merge now asks the press's own rule. A closed record that was not billed still blocks.
- ONE-DOOR-1's record had no line 4.

## Gates (sandbox PostgreSQL 16, Node 22.22.2, the machine's Chromium)
The first lane's, on `ac019821d`, before `a5ee243ea` was merged:
- PostgreSQL and browser: 40 files, all green, among them `totals-kept` 1/0 (582 s on a busy machine, estimate 440), `filtered-aggregates` 6/0, `universal-calculations-2` 13/0, `approved-linked-step` 8/0, `linked-step` 14/0, `x30-approval-block` 30/0, `bill-stages` 18/0, `merge-owed` 5/0, `merge-records` 15/0, `merge-running-time` 12/0, `ready-to-bill` 10/0. The linked-step and approval files ran before the last repairs of the merge of duplicates, which touch no code of theirs.
- Unit: 352 files, 4,150 passed, 0 failed, `compile-perf-combined` 5/0 among them.
- Architecture: all 42 files. Red only here: three tests of `dependency-boundaries` and one of `repository-hygiene` need a real `docker ps`; two of `test-lock-observability` say that a lease cannot be recorded. ONE-DOOR-1 found the same six on the untouched base.
- Clean: typecheck, the production build, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (5,744 entries), `git diff --check origin/main...HEAD`.

## Controls for GitHub: 38 new, 9 re-pointed
- **New.** TOTALS-KEPT-1 (8), ONE-DOOR-1 (6), BILL-LINES-STAGE-1 (18), BATCH-260 (6).
- **Re-pointed.** G16-LINKED-READS-S2: `header-write-rederives-lines`, `move-with-patch-rederives-lines`, `header-derived-before-lines`, `re-derived-line-audited`, `approved-change-rederives-lines`. HOLD-WRITERS-1 `hold-writers-linked-move-rederives`; CALCULATIONS-JOINT-1 `joint-linked-move-refreshes-totals`; UNIVERSAL-CALCULATIONS-2 `stored-total-refreshed-by-header-rederive`; LINKED-STEP-S1 `linked-step-approval-refused`.
- Worth a run because their test grew: G13-FILTERED-AGGREGATES and UNIVERSAL-CALCULATIONS-2, whole.
- **Run here, red and restored:** the six of BATCH-260, each red for its declared reason. The 32 of the three pieces and the 9 re-pointed ones were not run in this lane.

## Not verified
Full CI and hosted times. The controls not named as run here. Issue of a draft with collected records is tested in words only. What each piece's own record lists.

## For the owner, two sentences each
- **Totals that stay.** A total on rentals, units or goods receipts now keeps working after you add a price rule or let them move stock; before, it was refused. A total can still not count invoices or the stock books.
- **Approve once, both happen.** An action that needs a yes may now also do its step on the linked record, and the approver reads both before saying yes. If one of the two cannot be done, neither is.
- **Where a record is billed.** You choose the stages in which a record's lines and hours are billed, and a cancelled record is not billed any more. Before you cancel, the page says what is not billed yet; a last stage marked "Blocked" counts as cancelled from the first day.

## Test it yourself
1. Customize, a record with lines and a customer invoice: tick Open and Closed under "Billed in these stages", publish, make a record and press Cancel: read what is not billed yet.
2. Put an approval on an action that also moves a linked record, ask for it, and read as the approver what will happen to both.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/bill-stages.test.ts` (about 3 minutes).
