Verdict: REVISE
23efda93637710bce3833b6408b2277017de81ae

STEPS-1, first independent review. Read against 0f6afa196 (own commits only). The branch moved to cbda25730 while I read: only the record and its control file changed, no code, so all of this holds for that tip.
Everything below is by reading SQL and code, except where "run" is written. No database was used.

## Blocking

1. **"Only when it can" breaks every bill step in the same list.** `linked-step-runner.ts:1167` opens the savepoint `linked_move_optional` and never releases it, neither after success nor after the rollback at :1178. Everything written later in the list then carries the number of the inner transaction. The bill's `open_item_supply_lines` looks for its receipt with `r.xmin = pg_current_xact_id()` (`0082:71`, still called by 0093, 0159, 0239) and finds none: `openItem.supplyUnbound`. An action that itself records progress has the same comparison (`0114:53`).
   Example: "Complete visit: start the job if it can; bill lines." Job in Waiting: the bill is refused, always, and the visit cannot be completed. Job already in another stage at the review: it works, because no savepoint is opened. So the list fails exactly when the optional step can run.
   Fix: `RELEASE SAVEPOINT` on both paths. The linked record's own rows written inside it keep the inner number: check that nothing compares those later.
   Test: optional move that runs, then bill lines; the same with a move that a rule refuses; the same on a move that records progress.

2. **A return, then a move that needs it, then a draft or the clock can never be confirmed.** The rehearsal leaves booking steps out (`linked-step-runner.ts:955`) but still runs the moves after them. A closing move is refused while the booking is open (`record-state-move.ts:229`, migration 0205).
   Example: "End visit: return the unit; close the rental; clock me out." The design is accepted. The review says that the rental cannot be closed because the unit is still out, and gives no token, every time. Without "clock me out" there is no rehearsal, and the same list works.
   Fix: run the booking steps in the rehearsal too, or refuse such a list in words when the design is saved.
   Test: this list, reviewed and confirmed; and the review leaves no grant behind.

3. **Lists that can never finish are accepted (claim 2).** My model against the real design checker (run) accepted all of these:
   - "Clock in on the Job, clock in on the Second job", and "clock in, then clock out" of the same job: a person has one open entry (0256). The second clock-in is always refused. For the pair, the entry to close is read at the review, before the first step has made it (`linked-step-runner.ts:685`), so there is never one.
   - "Move the Job to Parts used, then make the slip on the Job", where the slip's button works only in Open. The stage is compared only for the pressed record itself (`linked-step.ts:713-727`), not for a record that the same list has just moved.
   Fix: compare the stage of a linked record after the list's own move on it; at most one clock-in, and no clock-out after it. Offer the same choices in the form and to the assistant.
   Test: each of the lists above is refused in words. "Clock out of A, clock in on B" stays allowed.

4. **One operation used twice in a list always fails.** `record_creation_batches` has the key (transaction, request, action) (`0070:8`), and the outbox trigger adds one row per accepted write (`0070:78`). All steps of a list share one request and one transaction, so the second write with the same action is a duplicate key.
   Examples: "Start on the Job" through link A and "Start" through link B, two different jobs (accepted by the checker, run). Or two actions that both make a Work order from the visit, "Make delivery docket" and "Make collection docket": both are sealed under the Work order's own create action.
   `withRecordWriterChildRequest` in `record-writer-transaction.ts` exists for exactly this ("a distinct batch for each row of the same action"), but it uses a savepoint, which brings back defect 1 for a bill. Fix: a request of its own per step without a savepoint, or refuse such a list in words.
   Test: both examples on a database, with a workflow that listens to the move, which must fire twice.

5. **The lock order is not one order once a list drafts something (claim 3).** `step-locks.ts` locks the records first. Then the bill step takes its advisory key, and `docgen-bill.ts:479` says of that key "no row lock is taken before it". The button alone takes the key first and the record row after.
   Example: Ann confirms "complete and bill" on visit V while Bob presses Bill lines on V. Ann holds the row and waits for the key; Bob holds the key and waits for the row. That is a deadlock. Two lists on unrelated records, one "make a record, bill" and one "bill, make a record", also take the two number sequences in opposite order.
   The result is safe (one of them is told to try again), but the review runs the list too, so merely opening the confirmation page can do this, for up to 30 seconds.
   Fix: take the advisory keys of all steps, sorted, before the row locks. For the number sequences: one fixed order, or name it as a known limit.
   Test: button against list on one record, on two connections, many rounds, with no 40P01 in the log; the same with a review instead of a confirmation.

6. **The words are untrue beside a step that may stay undone.** The page prints "1. Job J-1 will not be moved ... This action goes on without that step. 2. ... All of it is done together, or none of it." (run). The owner and the approver read "does 2 steps in this order, all of them or none: 1. ... (may stay undone)" (`step-list-words.ts:78`). The form and the assistant's guide say the same (`customize-screen.ts:5663`, `ai-draft-kinds.ts:336`).
   Fix: with such a step, say "Everything else is done together, or none of it." The lane's own unit test expects the untrue sentence and changes with it.

## Smaller, not blocking
- The same request sent again after the draft was edited or archived answers "changed, check again" instead of what was done (the comparison is read from the draft as it is now). Claim 6 holds only while the draft is untouched.
- Two links that name one record with two different moves pass the review and are "stale" at every confirmation; only the same operation twice is caught (`sameTwice`).
- The comparison of the draft leaves out date-times and the bill's header: a service period that moved without another amount is not noticed.
- A person who may not read the draft may still confirm it; the page says that the lines are not shown. A fair choice, but the record must say it.
- The approver reads "both are done, or neither" once per step, also in a list of four.
- Taking off a step on the record itself still says "on the X it links to".
- For a credit note as a step (RETURN-CREDIT-1) the refusal speaks of "billing clocked time and collecting records".

## Controls
Nine, all on real lines. Missing: the released savepoint (1); booking step plus draft (2); each design rule (3); the advisory order (5). No database test joins a draft or the clock with a booking step, or with a step that may stay undone: that is where 1 and 2 were missed.

## Checked and right
- Rights: every step asks the presser's right in that record's company; an optional step asks it before it is passed over; a missing right refuses all.
- The approval binds the whole list, its order and its outcomes.
- The rehearsal is one transaction that is rolled back: no number, receipt, outbox row, event or clock entry stays.
- `time-clock.ts`, `line-stock-draft.ts` and `docgen-capability-executor.ts` do on their own what they did before.
- Nothing posts, issues or takes stock.
- Bytes (run): whole compiled releases of three one-step designs (hand-over, move, move with approval) are identical on the base and here. No new code in the stored-release check. A list declares reader 186, which older runtimes refuse.
- Costs (COST-HIDDEN-1 is already in the base): the drafts on the review page go through the person's own reads, which withhold costs.

## Join notes for BATCH-261 (trial merges, run)
Silent, git shows nothing:
- **BOOKING-EDGES-1, GREEN-TAG-1, FACTS-1, `doneByOwnStep` in `move-condition.ts`**: a condition "the Job must be Started" is dropped when the action has a step that starts the Job. With `whenRefused: 'goOn'` that step may stay undone, and then the visit completes with a job that never started. It must count only steps without `goOn`. The same in FACTS-1's `projections.ts:1617` and in `guard-move.ts`.
- **BOOKING-EDGES-1 `record-holds.ts:101`** finds the step by its link only: with "hand over" and "move" on one link it reads the hand-over, so `keeps` is lost and the unit is let go. Find it by step ID. `record-hold.ts:183` (also in GREEN-TAG-1) reads only the first linked move: the ring check misses the second. FACTS-1's version reads all; take that one, with its `goesOn`, and carry `keeps` over.
- **GREEN-TAG-1**: its `invoke` asks for an opened record, this one asks for a list, and an action may now have both. Opened record first: the drafts find no whole transaction and are refused. List first: the second host transaction fails ("Nested record writer transaction"). Neither ever works: decide it, one host for both, or refused at design time. Its `record_writer_request` savepoint around the opened record's first move is defect 1 again if that move bills or records progress.
- **BILL-TAKEN-1**: its new line kind `taken` becomes a permitted bill step by itself (`linkableAction` refuses only `time`). "Make the slip, then bill what was taken" bills nothing of that slip, because a Ready slip has taken nothing: refuse it or say it.
- **BILL-LINES-STAGE-1**: stages that the owner chose stand in `gateStateIds`, which the design check reads. Its new default does not: with no stages chosen, a cancelled record is not billed. "Cancel, then bill lines" is accepted by the check and never works. Feed `bill-stages.ts` into `linkableAction`.
Seen as conflicts, work them by meaning:
- `linked-step-runner.ts`, `linked-step.ts`, `semantic-operation-gateway.ts`, `linked-step-review.ts` with BOOKING-EDGES-1, GREEN-TAG-1 and FACTS-1. "The record stays where it is" becomes one more outcome of the catalogue; every answer about a hold names its step; a cancel with several steps lets go once.
- READ-RIGHT-1: `approval-linked-step.ts`, keep both `undeclared` and `whenRefused`; `recordReadState` without `readBackQueryId`.
- TOTALS-KEPT-1: conflicts only in lists of tests; its own part is at compile time. One test: a stored total on the pressed record after a slip or bill step, on the page and in the comparison of the draft.
- RETURN-CREDIT-1 with BILL-TAKEN-1: 1 and 5 again, since both rewrite `docgen-bill.ts`.
- Reader: TOTALS-SHOWN-1 is told to give up 187 and takes a lower number in 260. 186 must then stand above every number joined before it, of ANY family (FACTS-1 uses 183 to 185; RETURN-CREDIT-1 and FACTS-1 both use 174). Equal numbers merge without a conflict. Shards 268 and 269 are taken in 260.

## What the record must say
- Claim 2: which lists are refused, and which dead ends are left. Claim 3: "one order" covers records, units and owners, not the engines' own keys and number sequences.
- That the review takes the locks of the whole list, for up to 30 seconds, and what a booking step means for the rehearsal.
- Claim 6 with its limit; the digest's gaps; that a person may confirm a draft that they may not read.
- Which combinations were tested on a database, and the placeholder `@@PG@@` filled in.

## Not verified
No PostgreSQL, browser, control or full suite was run. 1, 2, 4 and 5 are not run on a database; write their tests red first. The merged code of 261 was not built, and stored totals inside a list were not followed to the end. The lane's 16 pure tests pass (run).
