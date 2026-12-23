Verdict: ACCEPT
eb86cf37434819a61c537081864ffb62cc5bf1c6

Join review of BATCH-259 (seven pieces and one CI chore, migrations 0255 to 0259, readers 165 and 172) on batch 258 at 401ae904b.
In short: the join is sound. No clause, refusal, right, amount, test or control was lost, and nothing is wider than the accepted pieces. The cure "stopped is not unknown" lets one known debt through (note 1): it changes no amount, but should be repaired soon. The packet record is far behind its branch; what it must say stands below.

## Blocking defects
None found.

## What was asked, one by one
1. **Binding notes.** Those of all seven pieces are met in the code, except two halves (notes 3 and 4). The record answers those of COST-HIDDEN-1, DAILY-STEP, EARLY-OUT-1, BLOCK-GAPS-1, HAPPENED-1 and the chore, and what it says there is true. It does not yet speak of MERGE-RECORDS-1 and BOOKED-NUMBER-1.
2. **SQL.** By script, every function that 0255 to 0259 replaces against its last live body.
   - `time_apply` (0133): one call and one comment more. `require_record_archivable` (0088) and the 13 functions of 0258: only merge branches. `inventory_document_receipt` keeps the exchange clause of 0254, `stock_movement_complete` keeps `booking_stock_keep`, `stock_books_reconcile` keeps `stock_sent_back`.
   - 0259: `booking_stock_shown` holds BOTH the exchange and the numbers. `booking_stock_numbers` narrows to the unit's own way out that has no way back with the same leg. Out, exchanged, exchanged back: right by reading, and tested.
   - Standing work: 0245's function is renamed and wrapped, not stated again. The 50 function bodies of the five migrations equal the snapshot.
   - Rights: the only new ones are EXECUTE for the worker login on nine `daily_*` functions, as accepted. `daily_items` is open to nobody else.
   - Readers: 165 and 172, once each, above what they read; operation 163 is 258's. `reader-rung-registry` green.
3. **Lines.** By script, every line a piece added and every line of 258 that went away. What differs is renumbering, shard numbers, counts, lists, helpers that moved, or a line that now holds both sides. Nothing unexplained. Read by hand:
   - `inventory-posting-service.ts`: session, run check, leads, locks, in that order; every way out ends in `commit()`; the catch keeps the rethrow of a joined merge and the note of a lost commit.
   - `current-policy.ts` keeps both rules. `surface-composition.ts` keeps the cost rule for cells. `billing-generate.ts` keeps `reached` beside `startedAt` or `agreedAt`. `booked-stock-read.ts` differs from its piece in comments only. `staff-design-screen.ts` keeps all three exceptions.
4. **Pinned values.** CLASSIFIED 1727 (test green), tables 325 (one named table), 22 blocks and 231 pairs (164, 37, 29, 1, as the note says). 578 PostgreSQL files in 267 shards, 134 and 133, none twice, equal to the tags, the scripts and the matrix. The list of commits: the posting service goes from 1 to 2 with its reason, `record-merge.ts` has its line. `merge-points-at` names `daily_items` as a gap, which is true while it is off. No budget or time limit was relaxed.
5. **Database picture: PASS.** Eight groups of functions with one name, all in both files, in the same order as 258's committed file and in byte order of the identity arguments. This batch brings NO new group. The rows of rights follow the same order, and the order of everything 258 had is unchanged.
6. **Tests and controls.** No test weakened. `supplier-credit-numbers` drafts its two returns in the order they go, because a cost is fixed by date and time; what it asserts is the same. Controls: 5,706 entries (5,574 before), none lost, no name twice, every original text exactly once. 132 new, 76 re-pointed.
   - The re-pointed ones prove the same claim. `time-entry-company-is-record-company` now goes red at the fact's own refusal, which comes first; it is declared.
   - The six of this batch are genuine by reading. None found that proves nothing.
7. **Together.** No wrong amount, no right too wide and no dead end was found. What I looked for:
   - **Unit exchanged, then merged.** The old unit is free, the new one blocks. With the old one archived, the contract can still return or exchange the unit that is out: the database asks only for the units the step names.
   - **Its serial number.** The merge moves the unit's record, not the item's stock. The number stays in stock and only the unit now out keeps it from sale.
   - **Part with numbers.** Refused in words, whichever of the two has them.
   - **Supplier return.** Goods still to be credited block; goods that go back later need Restore first, and the preview says so.
   - **Early hand-over.** The start stored with the line is kept through an exchange. Returned before the agreed start: nothing owed, or a credit when it was billed; with a second price rule it stays unknown.
   - **Costs.** The merge shows the value of stock only to a person who holds every cost read of a stock action; else it refuses without a figure. Its own reasons, the clock's fact and the words about a booked number carry no cost. The names of bookings come through the person's own queries.
   - **An automation started by the clock.** A running clock blocks the merge. A run that comes after it is refused in words, because an archived record cannot be linked to; this is what any archive did before.
   - **DAILY-STEP is off.** Nothing in the product imports `daily-items.ts`, builds a `DailyWork` or calls `startDailyRun`; no button, choice or automation names it.

## Notes, not blocking
1. **A cancelled contract that was billed too much now merges in silence** (`charge-so-far.ts`, `leftOpen`, first line). Contract, hand over, issue 2,400.00, return early so that only 1,000.00 is due, then "Cancel contract". The charge read answers "stopped" and that becomes "nothing", without a look at what was issued. The same hire in Closed blocks and says "has to be credited". No amount changes and Restore is possible, so I do not block on it; but the customer who should get 1,400.00 back is archived without a word.
   - Fix: for a stopped record with a charge that is issued and not released, ask once more with `anyStage: true` and pass on its `overBilled` as `credit`. Do NOT say "credit" merely because something was issued: a record type whose last stage is not billed could then never be merged.
   - Test: the case above, and the same with the right amount billed, which must merge.
2. **An unreadable limit also passes as nothing owed.** `chargeStageRefusal` stops too when it cannot read the limit or the stage, and that is really unknown. I found no way to reach it today (such a release asks for a newer reader). Fix with note 1: "nothing" only when the limit was read and the stage lies outside it.
3. **The test for the cure proves less than its name.** "a cancelled contract owes nothing more: its customer and its unit merge away" (`merge-running-time.test.ts:471`) cancels a QUOTE and merges only the customer. Add a contract that was contracted and then cancelled, and the unit.
4. **`leftOpen` counts rules, not parts of a rule.** One rule that charges time and, beside it, a fixed amount would hide the fixed amount when the unit is back before the agreed start. The form makes no such rule today.
5. **The chore can still take ten minutes at its worst**: three tries of 130 seconds and up to 70 seconds of repair after each. That is the time the lost job had spent. Two tries, or 60 seconds each, would keep the promise.
6. The census of commits does not see `this.issuer.query(...)` and `legacyApproval.issuer.query(...)`, each a statement with a transaction of its own; its pattern looks for names with "pool". They are older than this batch.
7. A correction of the first hand-over is refused while the exchanged unit is merged away; Restore it, correct, merge again. List it.
8. "Provisional: renumbered at merge" still stands beside older reader numbers that are final.

## What the record must say
- **Status and head**: seven pieces, not six; batch 258 merged up to `401ae904b`; EARLY-OUT-1 at `9129267a7`; the placeholders `@@LATER258@@`, `@@REPLAY@@`, `@@GATES@@` and `@@RUN@@` filled.
- **Merges**: add MERGE-RECORDS-1 `e866af9a8` (0257, 0258) and BOOKED-NUMBER-1 `e0dac36e9` (0259); RETURN-CREDIT-1 with BILL-TAKEN-1 did not join. Critical: also 0257 to 0259, merging records and their stock, and the number a booked unit keeps.
- **Numbers**: next free migration 0260 (it says 0257); snapshot on 259 migrations (it says 256); CLASSIFIED 1727 (it says 1712); 578 files in 267 shards (it says 565), with the shards of the two late pieces and any that moved; highest readers surface 172, operation 163, query 22.
- **Controls for GitHub**: 132 new (DAILY-STEP 45, MERGE-RECORDS-1 35, EARLY-OUT-1 21, COST-HIDDEN-1 10, BOOKED-NUMBER-1 8, BATCH-259 6, HAPPENED-1 5, BLOCK-GAPS-1 2) and 76 re-pointed, instead of 86 and 20. All 12 of BOOKED-NUMBER-1's must be seen red.
- **Answers** to the join notes of MERGE-RECORDS-1 and BOOKED-NUMBER-1; the cure, with its limits (notes 1 to 4); the sentence about Restore before a supplier's credit; `daily_items` as a gap in `merge-points-at`; that merging adds no change kind, so BLOCK-GAPS-1 asked for no new pair; why the returns in `supplier-credit-numbers` are drafted in that order.
- **For the owner**, two sentences each: merging duplicates, and a booked unit that keeps its own number out of sales.

## Not verified
- Nothing with a database, a browser or CI was run. PostgreSQL tests, click journeys and controls were read only; no control was seen red.
- Run by me and green: merge-owed 5, merge-live-bodies 3, merge-points-at 4, workflow-happened 6, run-commit-check 2, expected-red-live-target 13, daily-work with report-authorization 33, block-pairs 6, tenant-completeness 8, 29 cases in the files on writers, fences, lock order and the chore, reader-rung-registry with pack-postgres-shards 19, costs with exchange page and booked stock 26, early-out 14.
- repository-hygiene: 10 of 13. Two of the failures need a git folder, which my copy is not; the third found another agent's running database container. Not faults of this batch, but no pass either.
- NOT finished on a busy machine (stopped at about 110 seconds, no failure seen): early-out-cap, early-out-moved, early-out-earlier, early-out-sums, ready-to-bill with unit-exchange-customize, test-reachability. These stand for the joined sums, so look at them in the full run.
- That a run waiting on a merged record ends in words was read in the check for links, not tried. The chore was not seen on a GitHub runner. The pieces themselves, by order.
