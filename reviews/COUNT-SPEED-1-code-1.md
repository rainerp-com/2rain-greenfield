Verdict: ACCEPT
5d50d305da296559816ea095ae771d10bd0e3edf

Code read against b14c63d0cb. Git only; nothing was run, so every red and green below is the record's word or follows from the text. `ips` = packages/postgres-provider/src/inventory-posting-service.ts, `0416` = db/migrations/0416_count_speed.sql, `291` = packet/BATCH-291 at 0ef0c8290d.

## Musts
None. No case was found in which stock or money is lost or doubled, a check is weaker, or somebody may do more.

## Shoulds
1. **The move between two companies has a new closing question and nothing that holds it.** 0416:355 (each line one movement, none left over) has no test and no control; the two controls for "left over" sit on 0416:184 and 0416:278 only. Cure: `oneLineMore` around one side of a move in `company-moves.test.ts`, and a third control. The old text did the same, so this is a missing lock on the door, not an open door.
2. **"None twice" has no control in any of the three functions.** Taking `count(DISTINCT k)` out leaves everything green. Two movements for one line are stopped earlier by the key on a movement's source, so the harm is small. Name it in the record, or build the case with the key taken off inside a test transaction.
3. **"A name is missing, so refused" (0416:33-35) has no test.** The compiler always writes item, unit and place, and the quantity is found by its field, so it cannot misfire today. One insert with a release that has no movement table, expected `stockAccounting.incomplete`, is enough.
4. **The lasting tests lack one case of the design read's list: one item twice in a document that takes stock away IN the books, with a cost that does not divide evenly.** A receipt has it (one item on twelve lines, thirds of a cent); for goods that leave, the new tests have it only outside the books. Example: 3 pieces at 10.00 in all, then one document with -1 and -1. Expected: the two lines take 6.66 or 6.67 together as the old code says, and stock plus journal give 10.00.
5. **The comparison of old and new cannot be repeated from the repository.** The record lists the 29 files and says what is left out, but not the way: how the ids were fixed, and where the tool is. Add three lines.
6. **One sentence changed.** A line of the companion document that is not written was named by its id; now the refusal says "the lines of companion transaction ... were not all written" (ips:10012-10017). Not reachable in ordinary use; say so in the record, which claims the old words everywhere.
7. `insertMovements` and `writeProjectionRows` throw away the count that `writeRows` returns. A missing row is caught (see answer 2), but later and in other words. Comparing the count costs one line each.
8. Two comments still speak of `insertMovement` (ips:11866, 11875).

## For the joiner
Trial merge with git only. Conflicts with 291: `ci.yml`, `inventory-posting-service.ts`, `line-stock-hold.ts`, `expected-red-live-target.test.ts`. With main 412a72fd: only the number in `expected-red-live-target.test.ts`; main changed none of the seven source files, and no migration.
1. **`freeAt` / `freeAtAll` (conflict in line-stock-hold.ts). Taking this branch's side drops 291's `heldOffFree` and held goods count as free again** for whoever waits, for a return to the supplier and for a count. Right: in `freeAtAll`, after `lockReservedStocks`, once `const unheld = await heldOffFree(client, cols.binding, company, shelves)`, and for each stock `unheld(itemId, locationId, <on hand less reserved>)`. `freeAt` stays the wrapper; then every caller has it.
2. **`enforceNegativeStock` (conflict in ips). This branch's side is empty there, so taking it silently drops the whole LOT-TRACE-1 check** ("held stock covers no reservation"). Taking 291's side whole writes `finalOnHand` and `reservedAfter` a second time. Right: keep this branch's block and put only 291's part from `if (holds && reservedAfter > 0n)` after the last refusal, inside `if (heldOf)`. `reserved.byNumber`, `heldByNumber`, `reservedBefore`, `projected` and `identityMovements` are all still there, and `reserved.byNumber` is untouched (ips:7206-7222).
3. **The same function, merged WITHOUT a conflict and wrong: two things called `holds`.** 291 adds a tenth parameter `holds` (what is held); this branch declares `const holds = shipment?.binding ?? binding.holds` in the body. It does not compile. Rename this branch's (for example `reservations`) and let the control `held-goods-taken-without-shipment` (HOLDS-HOME-1) follow. Never drop the parameter: then the check of point 2 asks the wrong thing.
4. The control `held-stock-covers-no-reservation` (LOT-TRACE-1) has its text in that conflict. Run it red again after the join.
5. `reservedAtIdentity` is gone from `fulfillment-lifecycle.ts`; in 291 only the old `freeAt` calls it. Also gone: `insertMovement`, `currentReservedAtIdentity`, `fulfillmentRowForPosting`, `shippedLedger`, `reservationRemainingForPosting`, `writeReservationBalanceForPosting`, `billedOnOrderLine`. No new caller in 291. `receivedLedger` stays for the order's own steps.
6. **The migration.** 291 has its own 0416 to 0419, so this one becomes the next free number (0420 today). 291 does not write any of the four functions again; their last texts are still 0413 (three) and 0384 (the move), so the text can be taken over as it is. 291 has no new insert into the two tables; one that comes later is covered by the triggers. The path stands in four controls of this packet and in those of BOOKED-STOCK-1, COUNT-BOOKS-1 (3), INTERCO-STOCK-1, INV-BOOKS-RECEIVE (2), X22-S1B-RAILS (3), and in the guarantee and the record.
7. The number of controls (2805 here, 2802 on main, 2822 in 291): count again, take no side. Write `ci.yml` and the schema snapshot anew; the snapshot merges without a conflict but is not proven that way.
8. After the join these must run in full: `count-speed`, `stock-books-receive`, `fulfillment`, `stock-tracking`, `company-moves`, `holds-ordered-for-removed`, `waiting-stock` and LOT-TRACE-1's own tests.

## Answers
**1. The five musts of the design read.**
1. Kept: `freeAt` asks `freeAtAll` for one place (line-stock-hold.ts:1047-1121). `heldOffFree` is for the join, point 1.
2. Kept: one BEFORE INSERT trigger on each table, always writes over, from the release of the yes, by `stock_quantity_column`, table name kept, missing means refused (0416:7-40). A line without a difference reads the names beside the posting, else the design (0416:105-114).
3. Kept, in all three functions; every field is still compared and `booking_stock_keep` still asked for each movement of a count (0416:157-184, 240-279, 330-355). See shoulds 1 and 2.
4. Kept: 300, 1,000 and 2,000 lines to the end of the commit, before and after, one line, and an item with a long history. The two old figures are explained by the machine, and the record says plainly that 3 seconds is not reached.
5. Kept. All 210 controls whose text lies in the seven files find it exactly once, and none points any more at an old text of the four functions; both checked on this commit.

**2. Nothing weaker.**
- Every question is asked of all lines, and judged line by line in the old order with the old words (should 6 is the one exception): clock floor, negative stock, reservations, numbers (ips:7090-7294), serials (6735-6769), receipts (goods-receipt.ts `assertReceiptBounds`), shipments (ips:8199-8375).
- One item on several lines: lines are still grouped by item and place, and balances still run line by line through history and document together (ips:7160-7203). The balance table is still moved by a trigger for each row; those now run at the end of the statement, one after the other, each seeing the last, and the balance must still go up one revision for each movement (ips:12843-12847).
- A line missing from a statement for many rows: movements are read back and must be exactly as many (ips:12298), reservations of the effect too (12142); companion lines are counted (10012) and read back one by one; count lines are compared by their own id and revision (10107-10113); reservations by count (ips, `changes.length`); the projections row by row in the two verifiers.
- Rows with different columns are refused before they are sent (posting-rows.ts:32-41), so no value is written as empty in silence.
- Empty: nothing is sent, or an empty list is asked. Large: all lines are one parameter, so the limit of 65,535 is far away; histories are read 500 stocks at a time.
- Repeats: the natural replay reads the document's movements by source once and compares each field as before (ips:12933-13029). Every planned movement takes its source from the same command (6070-6073), so the wider read finds the same rows.

**3. Locks.** The stock keys are not touched: one by one, in their order, before anything is read (ips:2243). After them: order lines, then the order (receipts); order, order lines, reservations and projections (shipments), each by id, ascending, as before. What was read before a lock is still only read again after it. Reservations of all stocks are now locked by record, ascending, over the whole document (reserved-stock.ts:125-139); before it was stock by stock. That is one order, the same as cancelling an order takes them, and better than before. Shipped and received amounts are read in two steps instead of one: safe, for every caller holds the reservation, the order line or the order, which a posting must lock too. Two documents in opposite order are tested; a count beside a sale has no test of its own here and rests on the unchanged keys.

**4. The migration.**
- Who writes `moved`: only the trigger. All rights on both tables were taken from every login in 0104 and none was given since; rows cannot be changed. A row that states names is written over.
- A release that changes between two postings: each posting carries the names of its own yes. The finishing functions still hold the release of the yes as the live one.
- A movement without a posting is refused as before; one of quantity zero is judged by the live release as before. The new excuse needs a posting of this company in this very transaction and a quantity of zero, so it excuses nothing that the old one did not.
- Old rows have no names. They are never asked: both ways demand a row of the running transaction (0416:64, 97, 106).
- Pairing: same item and amount twice are two source lines and two movements; zero differences are lines and are counted; a transfer has its own `out` and `in` lines, and the later check of the pair stands; undoings compare the movement they take back. A second movement for a line, or a line without one, is refused in each.
- Cents: no line that rounds or shares was changed. The costs of a receipt are collected in lists and put together once: same keys, same values.
- Compared with the texts of the base (0413, 0384): only the lines named in the record differ. Same SECURITY DEFINER and search_path; replacing keeps the rights; the two new functions are taken from PUBLIC and given to nobody.

**5. The tests.** The comparison covers what it says, as far as a record can show it: two rival tests are left out openly, and it is not repeatable (should 5). The changed controls follow their lines with the same claim, the same test and the same expected red; none is wider. The three lists of writers are stricter than before: a call of `writeRows` counts as a write, and the shared statement is listed itself. The lock test asks for the ascending order as well. The probe of a transfer that breaks half way still proves one side passed, the second refused and nothing written; what it no longer shows (the first side's own after-effects taken back) can no longer happen, because both sides are one statement. The four new controls each turn red for their own reason: a line too many posted (count, receipt), a wrong fact accepted, stated names kept.

**6. For the joiner:** above.

**7. RULE ZERO and rights.** Kept. No type, page or trade is named that was not in the old text; nothing a person sees. No grant, login, right, table or setting: two inner columns, one index, two triggers, two inner functions. The record's list is complete. **For the owner's list:** nothing.
