# UNIT-STOCK-2 — the owner links a bookable record to stock by clicking, with or without stock accounting (gap G12, slice 2)

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/UNIT-STOCK-2` from `origin/packet/BATCH-251` df7329037, joined with it at f64ffd050 (its record did not exist yet, so nothing there reads BUILT). Critical: posting kernel, stock value. Migration `0222_unit_stock_books.sql`, test shards 184 to 186: provisional. No table, role, permission kind, table grant or EXECUTE grant added.

## What exists, what was missing, what this slice builds
- Existed (UNIT-STOCK-1): the engine. `documentStock/v6` transfer, `postUnitTransfer`, the deferred pairing (`0221`). Only an authored release could declare the link; a company with stock accounting was refused; the confirmation did not say what would move.
- Existed: "Stock by location", "Stock by item" and "Inventory value" read the movements, so a unit that is out already shows at its out place, once. Proven here, not changed.
- Built: the existing change kind `addBookingSlotTasks` also says what stock a role moves (`packages/customization/src/booking-slot-stock.ts`): form, assistant, apply and reviewer's text over one catalog. No new change kind, no new assistant exception.
- Built: one guided design on the staff Builder, "Bookings that move stock" (`stocked-booking-draft.ts`): the booked record type with its three required links, the record type that books it, the booking, and the stock. It only composes members that already exist.
- Built: neutral decisions, a bound review, one instant, and the refusal at publish (below).
- Follow-ups: see the last section. **G12 stays open**, its line reworded: the combined business's own fleet was made without required links and is also reserved by class.

## Claims
1. In a company with stock accounting, a hand-over and a return each write one `neutralTransfer` outcome and no ledger line. Received 10 at 5 and 10 at 15, issued, handed over, issued, put back, returned, issued: every cost equals the same run without the hand-over, and stock value and ledger end at zero together. How costs are computed did not change.
2. The confirmation reads "Stock: 1 EA of X moves from A to B." and binds the three records. Changed after the review, or while the press waits for the locks: refused, nothing moves, review again. A press without a review is refused.
3. With no stated time, booking and stock carry one instant; the database compares them at commit.
4. A release that removes or changes a role's link while one of its units is out is refused: in words before approval and before it goes live (press Return, then publish again), and inside the pointer write for every other door, rollback included.
5. The link can be removed once every unit is back, and the next hand-over then moves no stock.
6. An owner alone does all of it by clicking from a blank company, under the purchase journey's honesty rules.

## Controls (`test/evidence/UNIT-STOCK-2.expected-red.json`)
@@CONTROLS@@
Older controls whose text moved with a function into 0222, or gained the new design's name, follow it with the same mutation: `document-books-retire`, `unit-stock-company`, `unit-stock-owner-company`, `x22-movement-anchor`, `x22-movement-outcome`, `x22-transfer-fact-values`, `receipt-books-hold`, `receipt-books-asset`, `builder-charge-exclusive`, `header-link-epoch`. Of these only `builder-charge-exclusive` was run (red, restored), and `plan-chain-approval`, whose file changed. "Stock moved without the booking" keeps slice 1's `unit-stock-pairing` and `unit-stock-transfer-alone`.

## Gates (lane, Node 22.22.2)
@@GATES@@

## Not verified
Full CI. The nine older controls named above that were not run. The fresh-tenant replay snapshot: @@REPLAY@@. The staff Builder has no form to remove or change a link; the Customize screen of the composed app has it (tested there). The refusal when read access changes between previewing and saving the new design (the check is the one the other designs use, and theirs is tested).

## Test it yourself
On the staff ERP: open any location, More, Customize, "Bookings that move stock". Name what is booked (say Tool) and what books it (say Visit), Preview booking, Save draft, Send for review, approve on Decisions, wait for Live. Receive five of an item. Make a second location for "out". Make a Tool with its item, where it is kept and where it is when out. Make a Visit, Hold the Tool from the next minute, Confirm, and when its hours begin press Hand over: read what will move, confirm. "Stock by location" shows four and one; "Stock by item" and "Inventory value" still show five; the trial balance has not moved. Press Return: five again.
```
export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/owner-clicks-unit-stock.test.ts   # the clicks
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/unit-stock-books.test.ts          # the money
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/unit-stock-publish.test.ts        # removing the link
```

## Decisions (one line each)
1. The links must be required, so they are made with the record type; a type whose links are optional is refused in words, not converted.
2. Every role that hands the same record over is linked and unlinked together; one left out would hand it over without its stock.
3. Removing a link retires its stock operation; linking again brings it back under the same ID and permission.
4. The stock operation has its own permission, made by the owner's published change, as ruling K1 (amendment C) asks; no other permission changed.
5. The assistant drafts the whole booking as one change with the same bytes as the Builder. It still cannot press Hand over for one record: it could not before (tested limit), and it was not widened.
6. A transfer no longer adds "issue" and "return" options to the stored stock fields (`packages/compiler/src/storage.ts`). It never used them, and with them the last link of an app could never be removed. Storage of releases without a transfer is unchanged.
7. Two booking refusals an owner meets (hours already begun, hours already over) had no words, and the page said the booking might have been made. They have sentences now.
8. Other topics' files, kept small: `customization-service.ts` and the pointer trigger (release activation), `surface-runtime.ts`, `app-server.ts` and `component-registry.ts` (Builder).
9. Tests changed because behaviour changed as ruled: slice 1's "enrolled company is refused" now expects acceptance with neutral outcomes; its link-removal test first expects the refusal, then sets the trigger aside to keep its old assertion.

## Follow-ups
Turn existing optional links into required ones, so a type already in use can be linked. Class, set and pool bookings of stock units. A staff Builder form to change or remove a link. The assistant pressing Hand over with the same review. Slice 4 of the ruling: a linked step that carries a stock hand-over.
