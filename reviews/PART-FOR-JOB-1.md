Verdict: REVISE
e341e0e579d9a37275dffafeeb2279c1b877dff0

First round. Read: `git diff f903acc18..e341e0e57` (50 files) and the code around it. By reading, plus the packet's own pure functions run with node in a private folder. No database, no repository suite.

## Blocking defects

**B1. Held stock can be taken while a line is being lowered.** `line-stock-hold.ts`, `settleArrivedHolds`.
It releases the hold and inserts a smaller new row WITHOUT the stock identity lock. Every other writer that inserts a hold (place move, slip, put-back, arrival) has that lock.
The kernel counts holds with `SELECT ... FOR NO KEY UPDATE` in READ COMMITTED (`currentReservedAtIdentity`; `reservedQuantity` and so `freeAt` do the same). When such a read waits for the old row, it wakes, finds it Released and drops it, and does not see the new row, which was not in its snapshot.
- Scenario: on hand 3, all held for job A. Ann lowers A's line from 3 to 2 (transaction open: old hold 3 released, new hold 2 written). Bob confirms a slip of 3 for job C. Bob's count waits, Ann commits, Bob counts 0 held, 3 - 3 = 0, posted. Job A now holds 2 of 0. After that a receipt of 1 at that place is refused too (1 on hand is less than 2 held).
- Same gap for a hold move or a sales reservation: 5 promised on 3.
- Fix: change the quantity on the SAME row (a waiting reader then re-reads 2), with its coverage and a named event; or take the identity locks of the line's holds before the record's row, before the request key, as `lineStockHoldIdentities` does for moves. Taking them inside `settle`, after the record's FOR SHARE, could deadlock with a receipt.
- Test: two connections in a forced order as in "cancel and receive at the same moment", the line edit held open after its write, the slip started; expect the slip refused. One control.

**B2. Rolling the change back strands every hold.** The record says so itself ("no way out"); it cannot ship that way.
In a design without a hold step, `orderedOn` is the only thing that lets a hold go. After "Roll back" `holdingBindings` returns nothing: Cancel, Close, lowering and removing no longer release; the record's own Take gets no relief and is refused as well (3 on hand, 3 held, takes 3); the reservation's own page answers "A hold is released by its own record, not here". The rollback card says only that records are kept.
- The only way out is to draft, approve and publish the same change again, and nobody says so.
- Fix, as RETURN-PART-2 (0247) and BATCH-258 (0252) do for the same kind of trap: count live holds the entered design cannot release, refuse the rollback in words that name the way out, and ask again inside the pointer write. A migration is justified; next free after BATCH-258 is 0254. Letting the holds go as part of the swap would also do.
- Test: arrival held, roll back, expect the refusal; let it go, roll back works. One control.

**B3. The same part can be bought twice and both orders say it will be held.** `document-editor.ts` `fillForRecord`, `ordered-for-read.ts` `purposeOf`, `web/src/ordered-for.ts` `supplyWords`.
What is short is worked out when the form OPENS. Nothing looks again when it is saved, and no page says afterwards that too much was ordered.
- Scenario: job needs 3. Ann and Bob both press "Order for this", both forms start with 3, both save. The job lists two orders and has no note. Both order pages say "What arrives is held for it." 6 are bought, 3 are held. One person with two tabs or the back button gets the same.
- The cause of the false sentence: `purposeOf` compares THIS order line with the line's whole quantity, not with what the line still owes after what was taken, is held, or comes on other orders. So it is also false when the job took 3 from the shelf meanwhile (point 6 of the brief: "says it is free stock now"), and always false for an item followed by lot or serial number, where nothing is ever held.
- Fix: on save of lines that name a record's line, work it out again and ask or say ("3 more than Job A needs: Order 7 already brings 3"); on the job a note when ordered + held + taken is above the need; on the order the sentence from what is still owed beyond the other sources, with its own words for followed items. No hard refusal needed.
- Test: two forms opened, both saved, the word is there; order line after the need was taken elsewhere; a followed item.

**B4. "Still to order" says 0 for goods the record will never get.** `ordered-for-read.ts` `supplyOf`, `line-stock-hold.ts` `arrivalStockFacts` / `freeAt`.
(a) What comes on orders is counted by the link alone; the item is not compared. Job ordered 3 pumps, went back to draft, the line became 3 seals. Job: 0 to order, no button; the offer says "everything it needs is held, free in stock or already ordered". The order's own page says "That line names another item, so nothing is held for it." The seals are never ordered. An order line naming lines of two records also counts as coming for both, and is held for neither.
(b) "Free on the shelf" is on hand less reservations. Units a booking keeps back (BOOKED-STOCK-1, already in this base) count as free: 3 on hand, all 3 booked, job needs 2: "nothing short", and the Take is then refused by the booking.
- Fix: count an order line only when its item is the line's item now and it names one record; take off what `booking_stock_held` holds, or say that some of it is booked.
- Test: both cases with numbers, and one control for the item.

## What held up
- Arrival hold: the real `lockArrivalHosts`, `planLineStockArrivals`, `applyLineStockHoldRelief`, `settleArrivedHolds`, `planLineStockHoldRelief`, `releaseLineStockHoldsOf` ran over a plain in-memory model with a design compiled from the packet's helpers: 4,200 random histories (3 jobs, 1 to 3 lines each, 6 order lines, mixed items and places, part and over deliveries, lowered, changed and removed lines, takes, cancel, close, back to draft), about 21,000 arrivals, with and without a hold step. 0 differences from "held = min(arrived for the line, needed - taken - held before)", never more held than needed or there, nothing for an ended job. With the need rule removed the model fails 1,953 times, so it bites. One connection only; returns to the shelf not modelled.
- Receipt against cancel: the record's lock before the plan, state read after it; the lock order (stock identities, document, records by ID, items) agrees with slips and unit hand-overs.
- Numbered items skipped; the booking check (0242) lets an arrival's hold and a shrunk hold through.
- Cost: nothing new is written; only the take carries it.
- Rights: no permission or grant; hidden record, order or shelf is said, not shown as 0; `STOCK_HELD` names nobody.
- `orderedOn` is absent from every design that does not choose it, no released file changed, rung 157 refuses older servers, a forged list is refused, the assistant drafts the form's change, the approver reads the author's sentence. Part returns before, after and beside it apply.
- Ten new controls: each text occurs once and each removes what it claims (`ordering-comes-with-a-right` guards an optional link, not a right: rename it). The two re-pointed older ones keep their meaning and occur once.

## Non-blocking notes
1. A way back from Cancelled takes Cancel off the list of moves that let go (tried: add "Cancelled to Open" to the helper design; releaseMoves becomes [close], arrivalStates gains cancelled). Parts then stay held for cancelled jobs and new arrivals are held for them. The approver's text does say it. Better: keep a move that let go before, or ask whether Cancel cancels, in the same change.
2. No plain way to let one part go. A drafted type has no move from Open to Draft, so an open job's lines are locked; a broken part or a more urgent job is refused with "have the record it is held for let it go", and no button does that. Take and then Put back frees it where there is no hold step. Say so, or add "Let go" on the held line.
3. The place and archive refusals say "Release the hold before ..."; a design without a hold step has no release.
4. An order in a step that is neither its first nor "On order" reads "(order closed)" and is offered again. Steps added later through Customize are put on the list by themselves, so only a hand-chosen list gets there.
5. Two jobs short of 2 with 2 on the shelf both read "nothing to order". Said in words, but worth a note on the page.
6. Speed, counted from the code, not measured. Job with 40 lines: about 125 person-level reads plus two shelf queries for each item and place and one more for each live reservation there; the line figures are read a second time. Order with 100 lines: 200 single reads plus 200 right checks; the same job is read once per line. Read lines and records in one list, or once per record. 10,000 open orders are not scanned for this (the link is indexed), only the draft list filters on the state. Pages of designs without the setting return at once.
7. The record still holds four placeholders (@CLICK@, @OLDCTL@, @GATES@, @NOTRUN@) under "BUILT (gates green in lane)".

## Join notes
- BATCH-258 is now fa2fb21e9: rungs 157 to 162 are taken (162 is `BILLING_PRICE_REACHED_SURFACE_READER`), so SERVICE-DUE-1 can no longer have 162. Give it 163 and this packet **164** (constant, unit test's 157, record). Shards up to 265 are taken, 266 to 268 promised: this packet moves to **269 to 272**. Migrations go up to 0253.
- Trial merge with fa2fb21e9: text conflicts in ci.yml, app-server.ts, component-registry.ts, package.json, ai-draft-kinds.ts, ai-draft.ts, record-additions.ts, composed-application-runtime.ts, run-matrix.sh, reachability-producers.ts. The kernel merges by itself: check that `holdReliefs` replaced `holdRelief` in the loop.
- SUPPLIER-CREDIT-1: (a) `receivedOn` counts confirmed arrivals only. After 2 of 3 go back the order is open for 2 again, but the job reads them as received and asks to order 2 more: bought twice. Take off what was sent back and add what was taken in again. (b) Goods taken in again are not a `receive`, so they are not held. (c) Sending back a held part is refused; see note 2.
- FREIGHT-COST-1: a later cost of an arrival whose part was already taken must reach that job through the take. This packet keeps no cost, so nothing here does it.
- BILL-TAKEN-1: a bill for the ordered part that also names the job counts beside the take; refuse or warn when the bill line comes from an order line that names a record's line.
- MERGE-RECORDS-1: a hold names record, line and item as text, an order line names the job's line. A merge of a job or part must treat a live hold as open business; after a part merge the two items differ, so nothing would be held.
- BOOKED-NUMBER-1: no clash while numbered items are never held; it replaces `reservation_stock_keep`, keep its exemption for goods that came in within the same transaction.

## Not verified
No PostgreSQL, browser, typecheck or control was run. B1 rests on PostgreSQL's documented READ COMMITTED behaviour and the two statements as written, not on a run. B2 to B4 were read, not reproduced. Page times and the clicked journey were not seen. Batch 257 itself was not reviewed.
