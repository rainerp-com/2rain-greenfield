# BATCH-259: join notes (the integrator's list; a piece joins only when its line says JOIN NOW)
Base: the final packet/BATCH-258. Reviews: reviews/<ID>.md on origin/claude/review-<ID>; read the join chapters of each.
Order: COST-HIDDEN-1; DAILY-STEP; then whichever has its JOIN NOW line; of these BOOKING-EDGES-1; GREEN-TAG-1; UNIT-EXCHANGE-1 (if 258 did not take it); EARLY-OUT-1; MERGE-RECORDS-1; then SERVICE-DUE-1, PART-FOR-JOB-1, BILL-TAKEN-1, RETURN-CREDIT-1, INVOICE-WORDS-1, BOOKED-NUMBER-1, FREIGHT-COST-1, COST-HIDDEN-1, BILL-LINES-STAGE-1 as they are accepted. If more than eight are ready, stop at eight and say so.
Numbers promised: SERVICE-DUE-1 reader 163, shards 266 to 268; PART-FOR-JOB-1 reader 164, shards 269 to 272; EARLY-OUT-1 reader 165, shards from 273. Migrations: next free from 0254 in the order of joining. Never more than 250 shards in one GitHub matrix.
- **DAILY-STEP 2e40b1989: ACCEPT (round 2). JOIN NOW** (into 259). It is switched off and stays off: nothing in the join may start, name or offer it. Migration 0248 becomes the next free one (also in 27 lines of its control file, `daily-work.test.ts:156`, `expected-red-live-target.test.ts:830`). With the join: the fault codes EHOSTUNREACH, ENETUNREACH, EAI_AGAIN, ENOTFOUND, 28P01 and 25006 are faults, never "The app refused this step" (`operation-fault.ts`, a unit test); the pools of the run's host get keepAlive and a query timeout. Six files of lists conflict: regenerate. Counts: 325 tables, CLASSIFIED again.
- BOOKING-EDGES-1: not yet (round 5 is being built). GREEN-TAG-1: after it, by its own lane (ruling THE OPENED RECORD TAKES THE UNIT OVER, ROUND-254.md).
- MERGE-RECORDS-1: accepted; its own lane brings it onto the final 258 first (ROUND 4 in ROUND-254.md).
- EARLY-OUT-1: its lane merges 258 itself (ROUND 2 in ROUND-254.md).

## BOOKED-NUMBER-1 (r2 ACCEPT at e0dac36e9; joins AFTER UNIT-EXCHANGE-1 and MERGE-RECORDS-1)
- Migration 0248 -> the next free number (0256 if MERGE-RECORDS-1 holds 0254 and 0255). Ten controls, three code comments, the guarantees document and `test/performance/booked-number-lines.ts` name the old number.
- UNIT-EXCHANGE-1 also replaces `booking_stock_shown`, and git shows NO conflict: the later migration must hold BOTH additions.
- Also with UNIT-EXCHANGE-1: `booking_stock_numbers` narrows to the unit's own hand-over that has not come back (exact clauses in reviews/BOOKED-NUMBER-1.md); a test: after an exchange the new unit does not carry the old unit's number.
- Before joining, list again which live functions GREEN-TAG-1 and BOOKING-EDGES-1 replace: `booked_stock_plan`, `booking_stock_keep`, `reservation_stock_keep`, `booking_stock_shown`.
- All 12 controls must be red in the full run (only 2 ran after the rewrite). Take batch 258's split ci.yml and regenerate.

## BILL-TAKEN-1 (r5 ACCEPT at 641c4e07e) and RETURN-CREDIT-1
- They join TOGETHER, as packet/RETURN-CREDIT-1, whose lane merges BILL-TAKEN-1 (rulings at the end of ROUND-254.md). Do not join either alone.
- With INVOICE-WORDS-1: `replaced(line.record_id)` must use the slip line's ID, or corrected words are lost at the next press; call `takenDescription`. Its surface reader is 169.
- With BILL-LINES-STAGE-1: `covered.add(lineId)` must be `unitId`.
- With MERGE-RECORDS-1: `unbilledLines` stops at the type check and needs a rule for the `taken` source.
- `open-item-capability-executor.ts`: keep `frees` beside `creditedGoods`. `line-stock-position-read.ts`, `line-position.ts`, `line-stock.ts`: keep both sides.
## FREIGHT-COST-1: under review; reader 170.

## COST-HIDDEN-1 9caf7c93f: ACCEPT (round 1). JOIN NOW, first
- Add `CI tier: pending full` as line 4 of its record. Shard 213 is provisional.
- `surface-composition.ts` by hand with later pieces: keep the `itemCostFieldIds` cell rule. `semantic-operation-gateway.ts` (GREEN-TAG-1): the cost wrapper stays around the whole of `invoke`. `serving-gateways.ts` (BOOKING-EDGES-1): keep `previewWithheldFields` and `previewMoveWarnings`; a move warning that rests on an item's cost must say nothing to a person who may not see it. New pages start from `withoutWithheldFields`.
- Exactly one get query keeps an `average_cost` result (the first one found decides the right). A new cost field on items must be added to `ITEM_COST_FIELDS`. With FREIGHT-COST-1: check that "Inventory value" names no new read.
- Small, with the join: read the eight permissions in one read instead of one after another, if that is simple; else list it. Titles of map groups, timeline facts and booking labels read the query with the cost removed.
- Run `item-cost-hidden`, `item-cost-hidden-clicks`, `shared-names-owner-built`, `replenishment`, and `owner-clicks-shared-names`, whose later cost steps never ran with this packet. Re-pin the X9 digest of `inventory-definition` if 258 has not.
- FREIGHT-COST-1: r1 REVISE; its lane joins 258 and MERGE-RECORDS-1 itself. It comes after MERGE-RECORDS-1, never before (four shared functions: the later one must hold both, or the added cents are silently forgotten).

## UNIT-EXCHANGE-1 2976baa94: ACCEPT (round 1; I read what came after it). JOIN NOW, after DAILY-STEP
- A later commit there only writes the final gate counts: take it when you merge again.
- Migration 0248 becomes the next free one; operation reader **171** (157 clashes silently). It restates `booking_apply`, `booking_stock_paired`, `booking_stock_matches`, `inventory_custody_movements`, `inventory_document_receipt`, `booking_stock_booked`, `booking_stock_shown`, `booking_owner_live`: rebuild each from the LIVE body of your branch plus its addition; compare with 258's migrations 0248 to 0253.
- Every reader of `custody` grants asks for the leg. BOOKED-NUMBER-1 comes after it (its own chapter above).
- EXCHANGE-STAGE-1 (moving the unit that came back to a stage of its own) is a later packet, on the stored holds.

## UNIT-EXCHANGE-1: final head e1192d9a0 (final gate counts and batch 257's test fixes over 2976baa94). Merge it once more.

## BLOCK-GAPS-1 cfdb2affa: ACCEPT. JOIN LAST, after every other piece
Docs, one architecture test and its data; no product code. Its test asks for the pairs of every new kind and choice: answer them in `test/helpers/block-pairs.ts` for what this batch joins (UNIT-EXCHANGE-1, COST-HIDDEN-1, MERGE-RECORDS-1, BOOKED-NUMBER-1, BILL-TAKEN-1 with RETURN-CREDIT-1), truthfully, from each packet's record; correct a cited text that moved. Never widen the test to let something through.

## EARLY-OUT-1 (code accepted at d7f9cfcad, round 3; take the branch's present head). JOIN NOW, after UNIT-EXCHANGE-1
- Reader 165, no migration, shards from 273 (yours to pack). It already stands on 258.
- By hand: `staff-design-screen.ts` keeps all three exceptions (`TICKS`, `EXCHANGE`, `EARLY_START_CONTROL`); if the last is lost the price rule form is refused. `test/helpers/rate-hires.ts` keeps both `book(booked, late)` and `tool(name)`. The other four conflicts are lists to regenerate.
- Write one test with UNIT-EXCHANGE-1: out an hour early, billed, exchanged, then the first hand-over corrected.
- Later pieces that write the line fence keep `startedAt` or `agreedAt`, and `reached` (RETURN-CREDIT-1, BILL-TAKEN-1).
- After the join run the `eo`, `rs1` and BILL-AT-CAP-1 controls, and `bs1-hours-not-warned`.
THE LIST for 259 is at most: COST-HIDDEN-1, DAILY-STEP, UNIT-EXCHANGE-1, EARLY-OUT-1, MERGE-RECORDS-1, BOOKED-NUMBER-1, RETURN-CREDIT-1 (with BILL-TAKEN-1), BLOCK-GAPS-1. Each joins when it has its JOIN NOW line; when 258 is on main and the rest is not ready within an hour, close with what you have.

## HAPPENED-1 0782c319c: ACCEPT (round 1, nothing to fix). JOIN NOW; it takes UNIT-EXCHANGE-1's place, which came with batch 258
- Migration: next free of yours. With the file name change also: one control of HAPPENED-1, the 18 controls of TIME-CLOCK-1, a comment in `time-clock.ts`. It restates `time_apply` (0133) plus one line.
- Reader 172, surface family. **A runtime accepts every rung up to its highest**: at your end every surface rung in the tree must be real, and every packet that joins in a LATER batch takes rungs above your highest (say your highest in the record).
- By hand: `ci.yml`, `package.json`, `reachability-producers.ts`, the count in `expected-red-live-target.test.ts` (add both). `block-pairs.ts`: time+auto and stock+auto, as its record says; BLOCK-GAPS-1 is already in your branch.
- Put this one sentence into what the approver reads for a clock start: a follow-up made at clock-out tells its readers that somebody left that record, and when, not who.
THE LIST for 259 is now: COST-HIDDEN-1, DAILY-STEP, EARLY-OUT-1, BLOCK-GAPS-1 (in), HAPPENED-1 (join now), MERGE-RECORDS-1, BOOKED-NUMBER-1, RETURN-CREDIT-1 with BILL-TAKEN-1 (each when its line comes). Closed after these.

## A chore of yours, CI only: the install step of the browser jobs must not eat a job's time
Merge run 51283477327 (batch 257) lost "Operations browser runner": `playwright install-deps chromium` in `.github/actions/install-chromium/action.yml` took 10.5 minutes on a slow package mirror, and the job hit its 20 minutes with its tests half done. The browser itself came from the cache. Cure it there, once for all jobs: when the browser is cached, ask first whether every shared library it needs is present on the runner (`ldd` on the cached headless shell and chrome, no "not found") and skip the packages if so; else install them with a time limit per try and up to three tries. No job's time limit is raised, no test is left out. Say in the log which way was taken.

## MERGE-RECORDS-1 e866af9a8 (code accepted, checked against batch 258): JOIN NOW, after HAPPENED-1
The check's join notes are reviews/MERGE-RECORDS-1.md on origin/claude/review-MERGE-RECORDS-1; answer each in the record. The ones that go wrong without a conflict:
- Two migrations, next free of yours (git accepts two files numbered alike). Schema snapshot again at the end, **in the test image's order**: compare the order of functions of one name with batch 258's committed file (`attest_booking_approval`); batches 256 and 258 were both wrong there.
- `inventory-posting-service.ts` by hand: `runWriteCheck` directly after `setTrustedIdentity`, then the leads, then the locks; both merge exits end in `await commit()`; the catch keeps `noteLostCommit` AND the rethrow of a joined merge.
- `record-merge.ts` gets its line in `ALONE` of `run-commit-check`; `daily_items` its answer in `merge-points-at`.
**Cure at the join, one cause, three faces** (`record-merge.ts:379` takes "stopped" for "unknown"): a CANCELLED contract of the booked form, and with EARLY-OUT-1 a hire returned before its agreed start, block the merge of that customer or unit for ever. A charge read that answers "stopped, nothing more is owed" counts as known: zero open, or the amount it says. Only an answer that really cannot be worked out refuses, and then it names the record and what to do. Tests for both, one control. And the preview says that goods still to go back on a merged supplier's old receipt need Restore before their credit.

## BOOKED-NUMBER-1 e0dac36e9 (accepted): JOIN NOW, after MERGE-RECORDS-1. Its migration after those two; its review's join notes are on origin/claude/review-BOOKED-NUMBER-1
Then CLOSE: RETURN-CREDIT-1 with BILL-TAKEN-1 is REVISE again (round 2 lane) and comes only if its JOIN NOW line stands here when the rest is joined and its gates are done; do not wait for it. When batch 258's final head is on its branch or on main, merge it, finish the gates and say BUILT.

## EARLY-OUT-1: its last commit is 9129267a7 (record only, BUILT). Merge it at your next merge; its record is the one the batch cites.

## BATCH-258 IS FINAL at e85cc7644: merge it once, then close
It is in its last full run and then in the merge queue; nothing more comes on that branch. The difference from 401ae904b is two entries in `test/evidence/BOOKED-STAGES-1.expected-red.json` and six records (line 4 now cites the green run: keep those lines). Its lane's own gates branch never came; do not wait for it. When your listed pieces and gates are done, last commit `docs(BATCH-259): record BUILT`.

## THE JOIN REVIEW: ACCEPT at eb86cf374 (reviews/BATCH-259.md on origin/claude/review-BATCH-259). To close:
1. The record, as its part "What the record must say": SEVEN pieces with their commits (MERGE-RECORDS-1 e866af9a8 as 0257 and 0258, BOOKED-NUMBER-1 e0dac36e9 as 0259, EARLY-OUT-1 at 9129267a7); RETURN-CREDIT-1 with BILL-TAKEN-1 did not join; next free migration 0260; highest readers surface 172, operation 163, query 22; CLASSIFIED and files counted again after your last merge; controls 132 new and 76 re-pointed (count them again); the join notes of the two late pieces answered; the cure "stopped is not unknown" with its limits; `daily_items` as a gap in `merge-points-at`; two plain sentences for the owner on merging duplicates and on booked units keeping their number. No `@@` left.
2. The browser install step: at most TWO tries of 90 s each, so it can never eat the job's time.
3. The test "a cancelled contract ... its customer and its unit merge away" cancels only a quote and merges only the customer: make it do what its name says, or name it for what it does.
4. NOT here, but in batch 260: a cancelled contract that was billed too much. Add no other code. Then `docs(BATCH-259): record BUILT`.
