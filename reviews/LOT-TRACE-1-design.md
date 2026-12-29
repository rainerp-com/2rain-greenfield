Verdict: REVISE
0b17f62dcdbe2f7c0afee51c0c5f761ba5db63de

Design read of `docs/execution/packets/LOT-TRACE-1.md`, by git reads only; nothing was run. Short names: IPS = packages/postgres-provider/src/inventory-posting-service.ts, P = packages/postgres-provider/src, C = packages/canonical-model/src, M = db/migrations.

**The direction is right.** One check in `#post` under one company lock is the right place, and I found no other writer of stock movements. Seven points need a cure in the record. All cures are small; no second design read is needed, the code reader checks them. Slices that do not touch them may start now.

## Faults, by weight

1. **A held unit cannot come back from the customer.** The design refuses "any movement that takes away of held stock, whatever its kind", and says goods that come back must be booked. Both cannot hold. The return of a booked unit is a transfer: minus one at the out place, plus one in the yard, under the unit's own number (`readCustodyImage` turns the places round, P/document-stock-custody.ts; `#unitPosting`, IPS 1628-1680).
   - Case: serial S-7 is out on hire. The maker recalls it, the office holds S-7. The customer brings it back: refused. The exchange for a good one is refused whole as well, because its second half is the same return (`postUnitExchange`).
   - Cure: the way back of a unit (`custody` phase `back`) passes the check; the way out never does. Tests: held while out, returned, still held in the yard, then not handed over; and an exchange of a held unit that is out.

2. **"Everything found on this side" does not say what it holds when the list is not whole.** Three cases are open:
   - The trace is cut at 12 steps or 2,000 rows. The press then holds less than the person believes, and the sentence that it was cut stands on the list, not on the press.
   - A company's view or the person's filter hides rows. Is it what is shown, or what was found?
   - The typed number exists on two items (lot "1" of a paint and serial "1" of a pump). The number is all a person types, so both trees are in one list and one press holds goods that have nothing to do with it.
   - Cure: the press works the trace out again from the ONE item and number of the row it stands on, never from the rows shown. The review says how many numbers, of how many items, and how many rows this person cannot open. When the trace is cut the press is refused: "This is not all, so not everything can be held at once. Hold what is shown one by one, or start from a later number." With two items of one number the list asks which. Compare the set again under the lock; changed is refused as everywhere.

3. **The trace stops without a word in two ordinary places.** That is the dangerous kind of wrong answer in a recall.
   - *A hired unit names no customer.* The facts of a hand-over have no record (`cost_object_*` null, `unitFacts` in IPS) and its document is the unit itself, so the existing way to a partner (`linksOf`, P/stock-number-trace.ts) finds none. "Each partner who got it" is then not true for hire, the first trade the platform is built for. Cure: go from the transfer to its booking and from there to the record it was booked for, by the derived transaction (`unitStockSubject`, P/unit-stock-transfer.ts); test with a made-up bookable type.
   - *A company without stock books has no finishes.* `platform.stock_finishes` is written only by `stock_finish_book`, has a foreign key to `stock_accounting_companies`, and the finish refuses `stockFinish.noStockBooks` (M/0288:52-62, 357; M/0376). Such a company brings made goods in by an ordinary receipt that may name the record. The trace would say "taken for job 12" and end, as if nothing was made. Cure: list goods that came in by a receipt naming that record as "Also came in for this record; whether they were made there is not recorded", count them among the ways that end, and say it in the explanation.

4. **Not every figure of free stock can see a hold, and nobody learns that a promise broke.**
   - The code readers can be cured at their two shared places (`freeAt` / `freeAtIdentities`, and reserve in P/fulfillment-lifecycle.ts:392-431), with numbers offered and the pick list. But "Available" on the item list, the buying list, and "short" on the sales order list are worked out by the compiled list engine from the stock balance and the status of the place (`usable`, packages/domain/src/app/list-declarations.ts:547-575 and 1053-1063; packages/domain/src/inventory/workspace.ts:839-856). That balance is by item and place, without a number, and that engine knows no hold. The plan for made parts takes its figure from there too (C/made-plan.ts:495). The design says "Available on pages" and does not say how.
   - Case: 10 pumps on hand, lot T with 6 is held. The item list says 10 available, "What is free" says 4, the buying list orders nothing.
   - Cure: name every reader in the record, each with the way it learns of a hold. One that cannot in this packet says so beside its figure; it never shows a number that contradicts "Held stock". At a held place leave out stock AND reservations, as for an unusable place today, or the figure goes below zero.
   - Promised already: place A has lot T 6 and lot U 4; order X has 4 reserved without a number. T is held. Another slip takes the 4 of U: `enforceNegativeStock` compares 6 left with 4 reserved and lets it through. X can never be delivered and nobody is told. Cure: in that check held stock does not cover a reservation, and a posting is refused only when it makes the shortfall larger (so X itself may still take its 4). And "Held stock" shows for each hold which records have it reserved or booked, not only the review before the press.
   - A held unit is still offered and booked for next week and refused at the gate. Smallest cure: the review and "Held stock" name its coming bookings, and the choice of a unit marks it as held.

5. **A hold can stop the whole company while it waits.** It takes the lock alone, so it waits for every open posting, and every new posting queues behind it. A long posting (many slips in one press, a move between companies) then makes the others wait up to 15 s (IPS 393), a list of steps 4.5 s, an import 1 s, and they fail. The design gives no limit.
   - Cure: holding and releasing wait at most two seconds, then say "Stock is being booked right now. Nothing was held. Press again." and give the lock up. Test: a long posting open, a hold waiting, a third person's posting.

6. **Undoing a finish passes as a return to the supplier.** Both are the effect `sendBack` with the role `sendBack`; only `gathered: 'undo'` tells them apart (P/document-stock.ts, packages/customization/src/finished-goods-draft.ts:213). With "may go back to the supplier" on, a held finished number can be taken out of stock by undoing its finish, and its parts put back and used elsewhere.
   - Cure: the allowance holds for `supplierReturn`, and for `sendBack` only where the binding has no `gathered`. One test with the allowance on.

7. **After the part is closed again, a hold can become one nobody can let go.** A role with a tick of a closed part cannot be saved (`ROLE_TICK_PARTS`, `partWaits`, P/staff-review-kinds.ts). If the only person with "May release held stock" leaves, nobody can be given it, and the stock stands for good.
   - Cure: the release tick may be given while any hold of the company stands, whether the part is open or not. The hold tick stays closed. Test: closed, last holder gone, a new one ticked, released.

## Take along, each with a named test

- **Goods of a merged part that come back to a held place.** The return lands and `#carryOn` (IPS 3856) at once takes the same goods out of the old part and into the one that stays, at the same place. The check would refuse that and with it the whole return. Let a merge's pair through where both halves are at the same place. (Items followed by number are never merged, `stockNumbered`, so number holds are safe here.)
- **The check must really see the hold.** `stock_hold_check` must be VOLATILE and take the lock in one statement and read in the next, at READ COMMITTED; as one STABLE or SQL function it reads the picture from before the wait. Refuse any other isolation, as `stock_return_within_issue` does. Test with two sessions, the hold committing while the posting waits.
- **"The hold takes no other lock" must be literally true for item and place.** The other buttons compare "underLocks" on the pressed record. If this one locks the item's row first and then waits for its lock, a transaction with several postings can close a circle. Order: its own form key, the policy epoch shared (as the posting does, so a tick just taken away counts), then the company's lock. No row of an item or a place. It stays an act of its own, never a step of a list.
- **An undone finish** leaves its row in `stock_finishes`. Take the goods sent back off it, whole or in part, or the trace and the press name goods that were never kept.
- **Goods finished before the part was taken** are listed too. Right, since parts are often booked late, but mark them "finished before it was taken".
- **"Held" already means "reserved"** in "What is free at each place now" (There, Held, Free; C/stock-sources.ts). There minus Held would no longer be Free. Give the new column another ID and word, and show it there too.
- **What the form tells.** "This number was never in stock here", "how much lies where" and "what is reserved" are facts of stock movements and reservations. Ask those reads first; without them the review says only that it holds.
- **Store the number as movements do** (`canonicalStockTrackingNumber`), or "t-1 " holds nothing.
- **A recall that comes before the goods.** "Never in stock here" refuses it, though a lot received later under a held number is held. Let it be a question in the review instead of a refusal.
- **A unit of a type that is not stock** is handed over by `booking_apply` alone and writes no movement (P/booking-capability-executor.ts:993-1012). "Everything at Shelf B is held" does not stop it. Say so in the review of a place.
- **A corrected hand-over time** of a held unit posts out and back again (`postUnitCorrection`). Decide it and say it; refusing is acceptable.
- **Speed.** `inventory_movement_facts` has no index on the record goods were taken for, and I found none on the number of a movement. Add the first in 0455 and measure with 100,000 movements in the company, not only 2,000 rows. `stock_holds_of` gives ended holds as well; the figures of free stock should ask for standing ones alone.

## For the orchestrator to decide
- **Collecting a recalled lot.** Moving held goods means release, move, hold again. In between anybody may ship them, and it needs the second right. A held number stays held wherever it lies, so a transfer by hand sets nothing free. Better: a person who may hold stock may move goods that are still held where they arrive. The brief lists "transfer" among what is refused, so this is not counted as a fault.
- **AI.** "An AI employee never has them" follows the older pattern (0306), but the owner said on 28 December that the AI gets all rights and limits come only from a company. Put it to the owner with the list.

## The ten questions, in short
1. **Every way out.** The only INSERT of a movement outside storage upgrades is `insertMovement` (IPS 7446), called twice, both inside `#post`. Shipment, own slips, hand-over, exchange, correction, merge, count, adjustment, transfer, company move, supplier return, direct delivery, undo of a receipt or finish: all through it. No database function writes movements. Reservations have writers of their own and take nothing out. The one way round is the unit that is not stock, above. A stored answer returns before the check, which is right: it moves nothing again.
2. **Locks.** After the item rows, beside the check for expired lots, is a sound place. A waiting hold can stand between two postings; the database resolves that kind of queue by letting the shared one pass, so I see no lasting circle as long as the third take-along holds. No starving: the queue is fair. The limit is fault 5.
3. **What is held.** A place's parent is chosen when it is made and cannot be changed later, and "change a link later" is only for types a company built, so no place is moved out of a hold. A new place inside a held one is held. Numbers are not renamed. Same number on two items: apart in the hold, mixed in the trace (fault 2).
4. Fault 4.
5. **Rights.** The shape is right, and stops one company from holding in another if each function asks the tick in the very company it writes, and a release checks that every hold it names is of that company. Search path and definer as in 0306.
6. Faults 2 and 3. That every number of a record counts for all that was finished on it is honest and is said.
7. Once and undo are right. A hold while a shipment is half done falls before or after it. Fault 7 is the only dead end.
8. **Quarantine.** Leaving it and listing "Marked, not held" is the best answer: making holds by itself would stop shipments companies agreed to. But it closes the gap only once the part is opened, somebody has the tick, and has pressed. Until then goods in quarantine still ship. Tell the owner exactly that. Better without surprise: the page of a place says beside the status "This alone does not stop anything from leaving" with the button to hold, and the review of a shipment from such a place says it in one line and refuses nothing.
9. **RULE ZERO** holds: sources, buttons and ticks, no type or trade named, and a company makes and removes it all. Leaving the old hand-made page is right as long as nothing is added to it.
10. **Speed.** One question for each posting is small beside what `#post` does. The trace is the risk, for want of indexes.

## Not read
The booking engine's SQL, the forms and page code, the assistant's kinds and its first call, the expected test files, the storage upgrade path. No speed was measured. The claim about queues in 2 is from how PostgreSQL works, not from a run.
