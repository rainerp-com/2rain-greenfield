Verdict: ACCEPT
b675e11f1ca3d0918a6ee1f6e5387a3c73cb7e5e

# BATCH-271, join review, part A: stock, buying, rights, pages

## Round 2

Read: `packet/FIX-271` at b675e11f1, only its difference from 081c3616a. Nothing was run. No open product defect in part A; nothing I read was made weaker by a repair.

### B1 is gone
`isCalledOff` takes the first stage and never calls it off while an action leaves it. 0308 reads the same stage, the default of the state column.
- My example: "Make call" makes one call in New; the total says 1; the second press is refused. After Plan and Call off, still 1 and still refused.
- The other way round: Dropped (only cancelling actions lead there, with a way back) counts 0 and makes room for one new call. The old one cannot come back while the new one stands in New. A request brought back counts once.
- An order in its first stage is billed by a button that names no stages, and its draft can be issued.
- New orders are on the pick list again.

Every reader of the rule was followed: the once button in all its forms (one record, per line, per linked record), 0308, the made total, billing of lines and of time, the issue of a draft, what is not billed yet, the hold on billed moves, the pick list, the approver's words and customer merge. The clock had it already and now shares the same function. Only a page does not know the first stage: there a stage that leads on also needs the mark Blocked, and the press decides.

### The rest
- **Joined tests, both there.** A direct line: planned 40.00, used 40.00 once, then 52.00 with 12.00 of freight. A pick list with holds: 6 come, 4 and 0 short, 2 and 3 short; a count finds 3, the list says 3 and 0, and the slip prepared before is refused.
- **The youngest gives way first.** The rest of a partly used hold goes before an older one: K 4, L 4, four go back, three of them L's: K 4, L 0. A record that is not locked is never skipped for an older one; the posting is then refused.
- **The yes to a return holds the names shown.** If another job is the youngest by then, the return is refused and read again. A retry of a posted return is not stopped. The undo of a direct delivery is not either: its review and its press both work it out after the put-back.
- **The choice taken back:** returns and counts go through, and old holds still give way, named.
- **The approver's sentence** no longer promises free stock where a move holds.
- **An opening count** goes again once after a deadlock, whole. The test makes the two meet and ends at 0, 0, 2 and 2.

### Filed (no round)
- A page can say "is New; bill it once it is ..." for a first stage that is marked Blocked; the press bills it all the same.
- `ordered-for-facts.ts` still counts a first stage as ended when a cancelling action leads back to it. That is older than this batch, and the record names it.
- The record still has `@@RAN@@`.
- All 7,552 changed texts of the controls stand exactly once at this commit.

BATCH-272: its tax on drafts and issue must call `liveStagesIn` / `firstStageOf`, never `isCalledOff` without a first stage. The rest of the watch list below stands.

---

## Round 1 (REVISE at 081c3616abb28850d4ae8b5df964b835e747ce3f)


Read: `packet/BATCH-271` at 081c3616a against its base da6cd62e3 (BATCH-270). Last commit seen: 302de7250 (notes only, no file changed). Everything here is read, nothing was run.

One blocking point: the joined rule for "cancelled" forgets the first stage. The stock crossings hold.

## Blocking

### B1. A new record can count as cancelled: one button makes the same request again and again, and the total says 0
Where: `packages/canonical-model/src/bill-stages.ts:31` (`isCalledOff`), and through it `packages/runtime/src/bill-stages.ts:87` (`cancelledStagesOf`), `db/migrations/0308_raised_over.sql` (`docgen_raised_over`), `packages/canonical-model/src/made-totals.ts:165` (`stagesOfType`).

`isCalledOff` says: a stage that only cancelling actions lead to is cancelled, also when an action leads on from it. No ordinary action leads to a FIRST stage. So one action marked "cancels" that goes back to it makes the first stage "cancelled", although every new record stands there.

Example. Requests: New, Planned. "Plan" New to Planned. "Call off" Planned to New, marked as cancelling (the mark is what lets held stock go). A visit has "Make request", once.
- Press: one request, in New. The total "Requests made" says 0, not 1.
- Press again: base 270 says "this record already raised one". Now the page and the database both call the first one over, let it go, and make a second. Five presses make five.
- With one record per line it is the lines that double: 4 pumps wanted, two presses, two requests for 4.
- "Plan" on the first goes through; "Plan" on the second is refused with "After this record was cancelled another one was made in its place". Nobody cancelled anything.

This comes from the join. SECTIONS-ONE-BILL-1 alone (3be2efd71) asked `isCancelledEnd`, which is right here, because an action leaves New. It also changes companies that already have such a design (point 7 of my task).

The design is allowed and is not far-fetched: neither Customize nor compile refuses it, and this batch's own `test/postgres/clock-over.test.ts:78` has it, "Called off, it is a new one again". Three other places already leave the first stage out: `clock-stages.ts` `stageIsOver` ("The first stage never is"), `direct-delivery.ts:951` `cancelledStates` ("Back to the first stage starts the record again") and `buying-orders.ts` `stagesOf` (`starting`).

For part B, same cause: a bill button that names no stages billed an order in its first stage "Open" before. With "Call off" Approved to Open it now answers "is Open; bill it once it is Approved", and a draft made there cannot be issued (`liveStagesOf`).

Smallest repair: the first stage is never "called off".
- Give `isCalledOff` the first stage. From a definition it is the lifecycle's `initialState` (`billStagesOf`, `stagesOfType`, `billed-moves.ts` has `book.initial`).
- At run time it is the default of the stage column, as `time-clock.ts` `firstStage` reads it. 0308 must take the same one.
- Where a page does not know it, do as LOOSE-ENDS-271 does: a stage that leads on counts only if it is also marked Blocked.
- Test in `batch-271-cancelled.test.ts` with the design above: made once, total 1, second press refused; after Plan and Call off still total 1 and refused. One control for the code and one for 0308.

In the same change, `endedOf` in `pick-list-read.ts:224` (new here) counts a stage as over when ANY cancelling action enters it. With the design above no request in New is ever on a pick list. Leave the first stage out there too.

## To do before the batch is green (small, no product change)

1. **One control will fail on GitHub.** `test/evidence/FIRST-PAGE-1.expected-red.json:170`, `first-page-part-asks-its-right`, expects "a button is shown to whoever may not press it". With the fault in, the test stops earlier, at `first-page-clicks.test.ts:153` (`data-first-page`). The lane repaired this in cc5249957, which came after the join. Merge that commit; in `merge-points-at.test.ts` keep the batch's own lines 355 and 356. Its other change (late jobs counted, not fixed at 2) is right too.
2. **Two joined tests that the notes ask for are missing.**
   - MADE-PLAN-1 with DROP-SHIP-1: a line delivered straight to the customer, planned 40.00, used 40.00, once. By reading it is right (`cost_plan_read` counts issues less returns on the job: 1 at 40.00). Record point 9 names only a limit. Add the case with 12.00 of freight as well: planned 40.00, cost 52.00.
   - SHOP-STOCK-1 with WAITING-STOCK-1: no pick list test has a hold in it. Example: 6 on the shelf, 4 held for job 1, job 2 wants 5. The list must say 4 and 0 short, then 2 and 3 short; when the hold gives way after printing, Take must read it again.
3. **Newer tips not merged:** SHOP-STOCK-1 b6f563d2c (one test, record) and SMALL-GAPS-271 d69adcfb6 (a longer wait in a journey).

## Smaller

4. **The five small points of WAITING-STOCK-1's acceptance are still open** and the batch record does not say so. The two that matter most:
   - `waiting-stock.ts:702`: goods that leave with part of a hold skip the rest of that hold, so an OLDER job gives way. L (younger) holds 4, K (older) holds 4. Three of L's and one of nobody's go back: L keeps 1 and K falls to 3. Right is L 0, K 4. K's record is not locked before either.
   - `ordered-on-words.ts:56`: the approver reads "is then free stock" although a move holds and the goods go to the next line that waits.
   - Also: returns and counts are refused beside old holds once the choice is taken back (`linesWait`, line 683); the yes to a return is not bound to the names shown; two paths are tested only at the gateway.
   The part is closed in the real sign-in, so this does not hold the merge if the record names it and BATCH-273 has it. The first is a few lines and is better done now.
5. **Opening stock now locks waiting records, but its press is not repeated after a deadlock.** `inventory-posting-service.ts` near 2736 locks waiting records too; `inventory-posting-capability-executor.ts:792` has no second try, while `document-stock-executor.ts:961` has one. Cancel of K, whose goods pass to L, has K and wants L; an opening count of another item has L and wants K. PostgreSQL ends one, and the person reads "PostgreSQL rejected inventory posting (40P01)". Nothing is lost and a second press works. Repair: the same single repeat. WAITING-STOCK-1's reason for none ("every record it locks holds stock already") is no longer true.
6. **Records.** WAITING-STOCK-1 still has `@@PROOF@@`, `@@CONTROLS@@`, `@@GATES@@`, `@@PROOF2@@` and reader 227. Several pieces still say BUILDING or IN PROGRESS. The claim block of BOOKS-MONTH-1 names `0304_monthly_books.sql` and MOVE-IN-1 names `0304_opening_stock.sql`; they are 0310 and 0309.

## Checked and right

- **Held once, let go once.** A direct delivery, its undo and its return to the supplier free nothing and take nothing (`passesThrough`), and a direct line never waits. By hand: two jobs want 2 and 1, one unit arrives, 1 and 0; a direct delivery and its undo leave 1 and 0; the customer brings one back, 2 and 0. Opening stock of 6 for 4 and 2 gives 4 and 2, its undo 0 and 0, both named before the yes. An ordinary count serves nobody, as designed. Only stages the design names wait.
- **Need is not doubled.** Need 4, on hand 4, all held: the plan buys 0. A direct line on order stands on both sides, then on neither. The one limit (a direct line not ordered yet counts as needed) is in the record.
- **Expiry and holds** do not meet: an item followed by lot is never held for a line.
- **Freight of two direct deliveries:** 5 at 50.00 on the shelf, one unit of the second (80.00, freight 12.00 each) comes back: shelf 342.00, jobs 80.00 then 92.00, and 92.00. The test says this.
- **Lock order:** the existing line first, then its order, in the functions restated here; made again and brought back at one moment lock the same row, and one is refused.
- **Restated SQL, each compared with the text before it:** `staff_member_closed_part` (0302, 0305, 0313, 0316), `staff_part_waits` (0311), `ledger_entry_planned` (0310, 0311), `require_record_archivable` (0307) and the stock functions of 0309 and 0311 hold every older row and arm. No guard is lost.
- **Numbers:** 0304 to 0316 in order; no code, test, control or guarantee names a migration file that is not there. Readers are unique within each family (228 is used once in each of three). 531 shards named in package.json.
- **Controls:** all 7,544 changed texts of all manifests stand exactly once in the joined tree, and no control name is used twice.
- **Rights:** the pick list, Late, the planned cost, the plan and a first page ask the person's own read first. A part, view or column resting on something hidden is left out with its name. Late reads in a read-only snapshot and writes nothing. The new kinds and parts are closed in the real sign-in, in the worker and in SQL alike.
- **Another company:** the pinned release digests of company B are unchanged; only the digests of the words the assistant is given moved, for its new kinds. B1 is the exception, for a company with such a design.

## What the second join (BATCH-272) must watch in this part

- `staff_part_waits`: start from 0311's text (it has `directDelivery`), then add income over months. `staff_member_closed_part`: start from 0316. `ledger_entry_planned`: start from 0311 and keep both arms (payment run, direct delivery).
- Stock functions (`stock_check_fresh`, `stock_books_reconcile_movements` and the like): start from 0309 or 0311, never from 270's text.
- 272's migrations come after 0316; its readers after 231 (operation), 234 (surface) and 228 (query). Pack shards, closed-part lists, schema picture and the count of controls once more, and count every changed text again: 272 points at functions that moved here.
- The repaired rule for "cancelled", with its first stage, must be the one 272's tax on drafts and issue asks.
- Direct delivery with tax on the supplier's bill: tax that is claimed back is not cost. 80.00 plus 4.00 tax stays 80.00 on the job, 0 on the shelf, and its undo gives the same back.
- Two suppliers paid in one run after a direct delivery (125.00) must stay green with 272's entry checks.
