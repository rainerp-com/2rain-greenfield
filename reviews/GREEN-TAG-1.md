Verdict: REVISE
1bfcaa45649f8d62aa05be8f6091304a2cbb4df1

GREEN-TAG-1, review round 4 (the lane's round 3). Code read at 56a293e74; the two later commits hold only the record and one control's words. Judged against my review of eaca792fa and the rulings "THE OPENED RECORD TAKES THE UNIT OVER", "ROUND 3" and "ROUND 3, START NOW". BOOKING-EDGES-1 itself is judged elsewhere (accepted at adc670d0f); here only how its stored hold is used.

In one line: the take-over, the finish rule, the exchange and the GENERAL RULE are built well; one silent defect is left, and it is small to cure: after an exchange whose booking is cancelled, the check is opened about the wrong unit.

## Blocking

### B1. The check is opened about the unit the record gave away, not the one it just brought in
Where: `packages/postgres-provider/src/opened-records.ts` 542-553 (`standsFor`) and 284 (`takeOver`), both run AFTER the step (`semantic-operation-gateway.ts` 2812, then 2821 and 2888); `db/migrations/0263_opened_record_holds.sql` 160-161 (`named`); the rule they ask is `record_unit_now`, 0261 line 130.

Why: `record_unit_now` first names the unit the record HAS. The step has just let it go, so no open hold is left. It then looks at the booking, and only in the states hold, confirmed, inUse and returned. A cancelled (or no-show) booking is skipped, so the answer falls back to the unit the record was signed for.

Scenario, in the packet's own company of `returned-unit-exchange.test.ts`, with the course of BOOKING-EDGES-1's own test "a booking cancelled after an exchange: the rent goes on with the other one":
1. Hire 1 books Loader 1. "Start" on the hire takes Loader 1 out (not handed over yet).
2. Loader 1 is exchanged for Loader 2. The hire now has Loader 2, which stands Out.
3. The customer cancels the booking. The hire still has Loader 2, as BOOKING-EDGES-1 promises.
4. Press "End", which brings the loader to Awaiting check and opens a Hire check. The review says, truly read before the step: "The Hire checks record it opens then has Fleet units Loader 2, and this record no longer has it."
5. What happens: Loader 2 goes to Awaiting check. The check is linked to Loader 1. If Loader 1 stands in any stage that stops bookings (still Out, or In repair, which is often why it was exchanged), the check also takes Loader 1. The hire's hold on Loader 2 is closed and nobody has Loader 2.

Harm: anybody who may press "Checked" on Loader 2 makes it Available and it is rented unchecked, while its check waits on Loader 1 and keeps Loader 1 out of rent. No refusal, no word, and the sentence before the yes was untrue. This is the very promise of the packet ("never quietly bookable in between").
The same root gives the wrong unit in two more cases: the booking was marked no-show after the exchange; and Loader 2 came back by Return, the hire books Loader 1 again for a next period before "End" is pressed (`record_unit_now` puts a live booking before the returned one).

Fix expected: decide the unit BEFORE the step, where it is right already. `beforeOpening` keeps, for every header link it reads, the unit it stands for (`overNow().heldId`, with `step`, so a step that takes anew stays right); `planOpenedRecord` and `takeOver` use that one and do not ask again. In 0263, `named` is first the unit whose hold over `opener_link` this very move let go in this transaction (the row line 163-165 already looks for), and only without one `record_unit_now`. Nothing wider: opener, link, move and transaction stay as they are.
Test that would catch it: in `returned-unit-exchange.test.ts`, `booked`, `act('start')`, `exchange(second)`, `cancel()`, then the warnings and the press of "End": the warning, the check's own link and the open hold all name the second loader, and the first has no hold. Once with the first still Out. One control: read after the step again. (Read from the code and the SQL; I may not run a database.)

## The five points asked
- **(a) Take-over and letting go.** Right apart from B1. One transaction, one instant, the unit's row locked, exactly this caller accepted (made in this transaction, the opener moved in it, both links naming one unit). The opened record's own moves are told to its hold; cancel, archive, finish and a further opening each let go or pass on, also by a customer's answer. A step that brings the unit back passes nothing on. Letting go never frees the unit's stage itself, so another holder is never overruled. The older bodies of 0261 are kept word for word but for the marked places; `booking_move_open` is 0260's plus `clocks`; no grant, new functions revoked from PUBLIC.
- **(b) Exchange.** The unit that comes back is read before the exchange, by booking and revision; none before the hand-over; the same request twice answers the same check. Right. See N1.
- **(c) Two people at once.** Revision on the opener, row lock on the unit before the holders are read, one retry after a deadlock, one connection. The header reads its lines without locking them, so ADR-0094 point 9 (existing line first, then its header) is kept: "Ready" against a changed answer lets exactly one win.
- **(d) A design of batch 259 going live again.** The recorded proof goes through the service, with approval, going live and the platform upgrade. I also composed nine more orders in batch 259 and here (locked stage or signature before and after the lines, edits that need an approval, later stages added): every one accepted there is accepted here.
- **(e) GENERAL RULE.** Kept: `openedStagesProblem` is asked in Customize only without "recorded", and the compiler judges only stages opened by this packet's own block. The other new refusals are about `opens` and `requires`, which are new.

## Points of my last review
Closed: the record is up to date; the leak in `#reviewLinkedMoves` (early line only without `heldBy`, with a test and a control); units held for ever; `keeps` on "Open with a queued unit"; other holders named before the yes, only to who may read them; `lockedStatesOf` in both orders with a true sentence; tracking, returned quantity and "not again" in `readTakePosition`; all compiler checks; `gt-repair-lets-go-for-another`. Still open and listed by the lane: LINE-APPROVED-EDIT-1, a right named although nothing is linked.

## Not blocking
- N1. An exchange that opens a check WITHOUT a first move: the first loader stays Out, the check has nothing, and "Take back" by hand frees it while the check is open. After a move of the record the same design would hold. Let the owner's sentence say so ("until its first move takes it, nobody has it"), or let the check have it.
- N2. "Finished" means no action leaves the stage. A job whose Done has a "Reopen" keeps the unit until it is archived. The by-hand refusal names it, so nothing is silent, but the owner's sentence "until it is finished" should say "until no action is left on it".
- N3. A record in which the unit is not copied ("Not usable" opens a job without its Fleet unit link) lets go and the job has nothing. Said before the yes; the form could point to the missing copy.
- N4. `docs/.../GREEN-TAG-1.md` "A record opened later is about the unit its opener has now" is untrue until B1 is cured.

## Controls (28)
Each original text occurs exactly once, also in the re-pointed older ones (BOOKING-EDGES-1 67, CANCEL-EFFECTS-1 16); no older control changes a function body that 0262 or 0263 replaced. Each removes what it names. The red runs are still going: do not take them as done.
Weak: `gt-refused-check-keeps-the-stock` may go red by waiting for a lock instead of by its declared reason: look at its run. `gt-opened-about-the-signed-unit` goes red by `recordHold.notOpened`, so it proves the database's refusal, not the link; the test of B1 closes that.

## Join notes for batch 262 (after BOOKING-EDGES-1 adc670d0f, which joins without a conflict; before FACTS-1 and STEPS-1)
SILENT, no conflict will show them:
1. **STEPS-1: one action with a list AND an opened record.** `#invokeOpening` and `#invokeActionList` each run the action by `#invokeOne`. Whichever is asked first, the other half is left out without a word: the invoice is drafted and no check is opened, or the reverse. Refuse the design in the compiler and the form (new blocks, so free), or run one inside the other; `writeTogether` throws inside a held writer. One test.
2. **SERVICE-DUE-1's seam `alreadyOpen`.** When a job is already open, `plan.already` returns before `takeOver`. But the check that opened it is finished and lets go, and the review has said "the Jobs record it opens then has Loader 1". Result: the unit stands In repair, held by nobody, and the open job does not have it. Either the open one takes the unit (the SQL refuses that today: not made in this transaction), or the step keeps its hold and the review names the open job. Decide it, say it before the yes, test it. `openFollowUpOfNew` also takes an advisory lock, here after the unit's row lock: check that no other caller takes the two the other way round.
3. **Numbers.** Migrations 0260 to 0262 exist on 261 too, STEPS-1 has a 0260: files with other names, so git says nothing. 0262 and 0263 must stay after BOOKING-EDGES-1's two, in this order; every control that names 0260 to 0263 moves with them.
4. **Reader 184 is taken twice** (`OPENED_RECORD_OPERATION_READER` here, `DOCGEN_WORDS_SURFACE_READER` on 261, which also has 179 to 183). FACTS-1 carries 183 to 185 for the same blocks: one set must go.
5. **STEPS-1: several steps over one link.** `passedLinks` (record-holds.ts 165), `stepOf` (251), `stagePutBy` (446) and `takesOver` read the FIRST step; `finishedLinks` and `record_hold_finish` read all. With "take in" and later "give back" in one list the first decides wrongly: the last one over the link must.
6. **FACTS-1 carries older copies** of `booking_move_open` (0255, 0256). Given higher numbers at the join they would run after ours and put the older body back: drop both, and its copies of `opened-records.ts` and the packet's tests give way to these.
7. Shards 266 to 276 are used on both sides: give new ones by the script; regenerate the snapshot.
LOUD: with 261 `semantic-operation-gateway.ts` (two places: keep `opens` and `stockCost`; keep the condition check and ONE-DOOR-1's comment), `module-runtime-interpreter.ts` (`previewMoveWarnings` beside `withOwnApproval`: keep both functions whole), `linked-step.ts`, `reader-rungs.ts`, `projections.ts`, `document-posting-engines.ts`; with STEPS-1 six places in `linked-step-runner.ts` (keep `!request.namedFirstMove`); with FACTS-1 `record-writer-transaction.ts`, `move-conditions.ts`, `line-stock-draft.ts`.
After the join run: `returned-unit-*`, `booking-edges-exchange*`, `pool-of-one`, `merge-*`, the recorded designs.

## Not verified
Nothing was run on a database or in a browser: B1 is read from the code, not reproduced. The lane's gates and 28 red runs were still going. I ran here: `opened-stages` 13 of 13, and the nine design orders by pure functions; `returned-unit` (unit) did not finish in my time limit on this laptop. The batch joins were computed in memory only, against 261 as it stood during this review. No statement here takes an owner ruling.
