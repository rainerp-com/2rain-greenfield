Verdict: ACCEPT
eec816bd9e250c0c348c08434b3bd9cad457d9a5

Design read, with the code already built (b14c63d0cb..eec816bd9e). Git only; nothing was run. Part A is right as built, part B is right with the rulings below, part C is not done. No second design read: the musts are for the code and are read there.

**RULE ZERO: kept.** It is the general posting; no type, page or trade is named. The one word `shipment` in `reserved-stock.ts` was in the old code too.

## What was asked
- **Same cents, same layers: yes, for A.** The program writes no cost. The facts and cents are made afterwards by the database, by the line's own id, not by the order of writing. The same item twice in one document: all movements are written in the old order, and the balance still moves once per movement.
- **Two people at once: no weaker.** The stock keys are taken first, as before, and everything that is now read together is read after them. The shipment's own reservations are locked before they are read.
- **A refused line: still named.** Stocks are judged one by one in the old order, with the old words. All is one transaction, so nothing stays half done.
- **Guards: none lost in the program.** Balance against movements, one step of revision per movement, the clock, negative stock, lots held by number and "posted before" are all still asked.
- **Speed: honest, but not yet for the case that matters.** The table is outside the books. A company with stock in its books has only 400 lines measured, after the change, and no "before". See must 4.

## Musts for the code
1. **One answer to "what is free".** `freeAtAll` is a second copy of `freeAt`. BATCH-291 (LOT-TRACE-1) changes `freeAt`: held stock is there, but not free. After a clean merge `freeAtAll` would still call held goods free, when a count takes goods away, on a return to the supplier and for waiting lines. Cure: now, `freeAt` becomes `freeAtAll` for one place. At the join, `heldOffFree` goes in there once; it already takes a list.
2. **The names in B are filled in by the database when the row is inserted, and nobody states them.** Many functions insert into the two tables, and neither table can be updated. So one BEFORE INSERT trigger on each, as `stock_marks_fixed` does: it always overwrites, and takes the names from the release of the yes behind the row. Do not write those functions whole again for this.
   - Keep the movement table's name too: a document's row has none today, and the check compares it.
   - Take the quantity by `stock_quantity_column`, not by the plain field (0413 says why).
   - No name found means refused, never passed.
   - A count line without a difference has no fact. Its excuse reads the design for every line today, and most lines of a count are such lines. It reads the names beside the posting's row in `inventory_legacy_posts`; where there is no such row, the design, as now.
3. **The finishing functions stay as strict when the lines are taken out once.** Each stored movement finds exactly one line of what was confirmed, each line exactly one movement, none twice, none left over. Every field compared today stays compared, and `booking_stock_keep` is still asked for each movement of a count. The same cure belongs in `stock_finish_legacy` and `stock_finish_company_move`, which copy the document in the same way.
4. **Measure in the books, before and after, from taking the stock keys to the end of the commit** (the deferred check runs there): 300, 1,000 and 2,000 lines, most without a difference, and some items with a long history. Also one line, in a company with many movements: the everyday posting must not get slower. Say which run each figure is from. The record says 4.0 s in one place and 3.7 s in another: explain or correct.
5. **Fourteen older controls lost their place in the code** (their old text is gone, or now stands there twice), and they guard exactly these lines. Let each follow its line, run red for its own reason and restored:
   - CUSTOM-RESERVATION-SOURCE-1 `hold-company-stock-only` (must 1 should cure it); HOLDS-HOME-1 `held-goods-taken-without-shipment`; LOT-SERIAL-1 `negative-check-ignores-tracking`
   - SALE-FULFILLMENT `stock-reducers-observe-live-reservations`, `correction-validates-resulting-reservation-backing`; STOCK-COUNTS-2 `count-physical-quantity-last-decimal`
   - posting-kernel-admission `verifier-returns-without-observing`, `recorded-at-floor-absent`
   - pur-2a `source-line-companion-column-never-written`, `companion-line-created-at-a-derived-revision`, `source-line-revision-does-not-advance`, `source-line-revision-recorded-wrongly-for-comparison`, `movement-names-a-foreign-companion-header`, `movement-created-at-a-wrong-revision`

## Rulings
- **A: yes.** Receipts, shipments and documents follow in the same way; their own rows stay locked by id, ascending.
- **B: yes,** with musts 2 and 3. Start from the newest text of each function (0413). Change its line in `posting-kernel-guarantees.md` in the same commit.
- **C: no.** It wins about 1.4 s and moves the guard that keeps the balance: a trigger for each statement does not fire on a partition written directly, so every partition, also one made later, would need its own. It also needs a re-baseline. Leave it out and report what was reached outside the books, also when that is above 3 seconds.
- **The comparison:** both ways start from the same rows and use the **same movement ids, line ids and clock**. The odd cent goes by line id, so with ids drawn anew a difference could be chance, or be explained away as chance. The old way is run from the old commit; no switch for it is shipped. The lasting tests hold expected figures.
- **Add to the list of proofs:** the same item twice in one document, once out and once in, with a cost that does not divide evenly; two lots of one item; a reservation held by number; a reservation shipped in part; two documents with the same items in opposite order at the same moment; the second of three lines refused, every table unchanged and the item named; Post pressed twice.
- **Point 2 (an arrival made afterwards from a bill): it is there already.** `copy-day.ts` asks `countedAfter` and says "Counted since ..."; it came with 1e4907f6d0 and has the control `b290-counted-since`. Build no second question. Add the test on a made-up type only if none exists.

## At the join
- **FIRST-STOCK-1 (ef985929f0) is already whole in this branch,** and BATCH-290 has since changed only records. This branch does not touch `document-generation.ts` or `guard-move.ts`; with point 2 as ruled it need not.
- **BATCH-291** adds a check at the end of `enforceNegativeStock` that reads `reserved.byNumber`: the numbers held **before** the shipment's own part is taken off. Here only `heldByNumber` is left, and that one is changed on the way. Keep an untouched copy; otherwise a shipment of held, reserved goods is judged on wrong figures. See also must 1.
- 0413 of BATCH-290 is 0408 in BATCH-291. `stock_movement_complete` and the finishing functions are written whole there: 0435 is written on the last text after the join.
- CLOSE-LIST-1 (`settlePress` in `#post`), DOOR-1 (logins) and CURRENCY-1 (one refusal) touch the same file elsewhere: keep both sides.

**For the owner's list:** nothing. No new right, login, table, page or refusal; two inner tables get columns, and two inner trigger functions are new, which nobody may call. The record says so when 0435 is there.
