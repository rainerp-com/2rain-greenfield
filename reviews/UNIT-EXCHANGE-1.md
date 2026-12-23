Verdict: ACCEPT
1343c838fbfc9727828d238aa86879e9118f3eaf

First round. Own commits only (0d0a931ef..tip). The record still has @@BASE@@, @@CONTROLS@@ and @@GATES@@: this verdict is on the code; the gates have to be green and written in before it joins.

## Blocking defects
None found. No silent defect of medium or higher severity.

## Fix before it joins (loud, small, not blocking)
F1. After "Stop exchange", "Unlink stock" can no longer be published. `packages/customization/src/booking-slot-exchange.ts:245` (`held.lifecycle = 'retired'`) leaves `booking.stock` on the retired operation; `booking-slot-stock.ts` (`movers`) unlinks active operations only; `bookingDeclarationProblem` also checks retired ones.
 Run with the real functions: allow, link stock, stop, unlink: the change is "applied", then the compiler refuses the release with COMPILER_PROJECTION_INVARIANT_FAILED on `...tool_exchange`. The owner reads no reason. The only way out is to allow the exchange again, unlink, and stop. The orders allow/link/unlink/stop and allow/stop/link compile.
 Fix: delete `booking.stock` from the exchange when it is stopped (allowing it again copies the hand-over anyway). Test: these four steps in `test/unit/unit-exchange-customize.test.ts`, then `release(...)`.

## What was checked, and how
1. Migration 0248. By script each of the eight restated functions was compared with its last live body in 0001 to 0247 (0221, 0224, 0242, 0129). Only the described additions differ; `booking_stock_keep`, tracking numbers, part returns and shared names lose nothing. SECURITY DEFINER, search_path and grants are kept; the new helpers are revoked from PUBLIC.
2. "Either half alone is refused, from any door." I modelled the commit rules (pairing, receipt, unique leg, movement check) and sent ARBITRARY sets of booking events and transfers at them: 1.9 million transactions on two bookings and later ones, three units of two items, wrong legs, wrong units, wrong bookings, halves left out, several events at once, stock linked and unlinked in between. 361,061 were accepted, 0 broke "one place, one holder, stock equals the count". With the back half, the out half, the leg equality or the "came from this leg" check removed, the model breaks within seconds. Note: a model of the SQL as I read it, not PostgreSQL.
3. `#post` with an open transaction. Without `joined`, statements, order, ids and audit row are the old ones. One client per exchange, none taken under a lock. The locks are those of a hand-over: stock identities of both units, sorted, first; then request key, diaries, endpoints and both items, policy. The second posting takes no lock another writer could hold in the other order. I found no new deadlock with hand-over, return, Generate charges or shipments.
4. Billing. The real quote function, one unbroken stretch against the same stretch cut by one to four exchanges, with pauses, returns and a first bill already issued with the exchange stated later inside it: one price a day, day and week, month, day/week/month, 28-day cheapest, cap, minimum, part days, hours: 3,438 histories, 0 differences. The same script on BILL-AT-CAP-1 and EARLY-OUT-1 as they stand: 0 differences.
5. Rights: the new right is by name only; form, assistant and approver share one sentence; a design without the setting keeps its bytes.

## Notes, one line each
N1. Meters: a meter period with an exchange in it stays "reading missing" for ever if readings are taken from bookings, and with opening and closing readings on the record it would subtract unit A's reading from unit B's (1,000 to 4,300 = 3,300 h). No owner can make such a rule in Customize today; whoever adds one must split the readings by leg first.
N2. A late exchange: the review looks from now to the end, while the engine also checks from the stated time. So the page may say nothing and the confirmation then refuses, with a true reason and without a change. Ask from the stated time.
N3. An overdue booking reads "The booking goes on until <a past date>", and only this very minute is checked: that the other unit is booked from tomorrow is not said. One sentence for the overdue case.
N4. Where a record's own moves take the unit it LINKS to into and out of a stage (linked step), those moves still act on the first unit after an exchange. The record says so; the person exchanging is not told. One line in the review when the record has such a link: "This record still names U-1".
N5. The unit's page also lists a booking whose unit was changed BEFORE the hand-over under "Out on bookings that were exchanged", though only one unit was ever out on it. True, but the record's page does not list it.
N6. The brief says six functions restated; there are eight, and the record's join notes name all eight. "Where" in the record should say so too.

## Controls
Counts: of 5,328 control entries none in a touched file misses its text or has it twice; none points into a function body that 0248 replaced. The seven new ones remove what they claim. The re-pointed older ones keep their mutation, with one exception:
C1. `unit-stock-pairing` now removes only the OUT half. No control removes the BACK half of `booking_stock_paired` (0248:66 to 69): a return without its stock. Add it.
Missing, in this order: the leg equality in `booking_stock_matches` (0248:35) and in `inventory_custody_movements` (0248:97); the other unit goes out BEFORE the first comes back (else the returning unit stands in for one that is not there); the second item is locked with the endpoints; the late exchange's instant on both transfers; an exchange refused on a cancelled record (no test at all, as the record admits); the reader floor 157; a unit's name on the record page only for who may read it.

## Join: BOOKING-EDGES-1 round 5 (read at ad62bc261, unfinished: `platform.record_holds`, `record_hold_write`, `record_holds_of`)
Its stored hold is "this record has the unit its LINK names, taken by a linked step". The exchange changes the booking, not the link. As both stand, after an exchange the order goes on holding A and is asked to bring A back, while B, which is out, is held by nobody and stands in a free stage. What must change:
1. In the exchange's own transaction the hold on A is closed and one on B is opened, if and only if this record held A over a link to the booked type. Never by a rule in the exchange itself: through `record_hold_write` only.
2. `took` reads the unit from the holder's stored link, and `record_hold_counts` drops a hold whose link names something else. So the link has to move to B in the same transaction first (a governed write of the order, under its own right), or the writer needs a form that is told the unit by the booking. The orchestrator must choose; the second leaves the contract's link as signed.
3. `record_hold_write` refuses outside a governed move (`north_star.creation_action`). The exchange is a booking write, so today it would raise `recordHold.outsideWrite`. Name this caller there, narrowly.
4. Close A before opening B (one open hold per holder and link). Both unit rows are to be locked in the endpoints' order BEFORE, by `booking_apply`; `letGo` takes FOR UPDATE itself and must find that lock held, not take it late.
5. Any stage move of A or B comes AFTER both transfers: the reviewed grant is tied to the unit's revision and digest, so a move in between refuses the exchange.
6. The review says it before the yes: A in a stopped stage held by another record stays; B not in a free stage is refused in words, on every route.
7. `booking_move_open` (`booked`) needs nothing: it reads the live booking and follows the exchange.
8. Until this is done, "BOOKING-EDGES-1 joined and the exchange allowed on a type with a linked step to the booked type" should be refused in Customize, in words, not left silent.
Tests: exchange, then finish the order; exchange back to the first; two orders on A; rollback and return of the release between.

## Join: the others
- BATCH-258: 0248 becomes the next free number after 0251 and BOOKED-NUMBER-1's; reader 157 is taken there by `DOCGEN_LINE_LINK_SURFACE_READER` and 158 to 161 by others: take 162 or higher, it merges SILENTLY; shards 258 and 259 move above 265. By hand: `inventory-posting-service.ts`, `document-posting.ts`, `document-posting-engines.ts`, `stock-tracking-units.test.ts`, `UNIT-STOCK-2.expected-red.json`. Then run my F1 case and count every control's text again.
- BOOKED-NUMBER-1, two things. (a) Both restate `booking_stock_shown` whole: the later one must hold both additions, or one is lost silently. (b) `booking_stock_numbers` joins EVERY `out` transfer of the booking. After D-1 is exchanged for D-2 it says that the unit now out carries both numbers: the availability answer lists D-1 as out although it is back in the yard, and one more D-1 is counted as booked at the out place, which refuses other moves there with a false reason. It must take only the open leg of that very unit (`booking_stock_open`, and `source_record_id = record_id`). Test: D-1 out, exchange to D-2: `numbers` holds D-2 only, and D-1 can be sold from the yard.
- GREEN-TAG-1: a check opens on `return` only (`returnedUnitBooking`), so the broken unit that comes back by an exchange gets none. Allow `swap` there. The unit is the one BEFORE the event: `bookedRecord` reads the booking afterwards and would open the check on the unit that just went out. It needs one record per leg, not per booking. `postUnitExchange` must get its connection from `writerConnection`, not from the pool, and put `north_star.request_id` back after the second posting: it is set for the transaction, so the check would be written under the wrong request. The assistant's Return and Exchange both.
- EARLY-OUT-1: legs are read by their first start, so an exchange changes nothing. One test: early hand-over, exchange, bill.
- BILL-AT-CAP-1: nothing to change in the amounts; its list and page must go on reading through one connection. One test with an exchange inside a period billed at its cap.
- SERVICE-DUE-1: the note reads the live booking and so names the new unit afterwards. The exchange's review should ask the same question for the unit that goes OUT ("U-2 is due for service on ... before the booking ends"), one read at a time and only with that right.
- GENERATE-POOL-1: the exchange takes one connection; keep it so.

## Not verified
Nothing was run on PostgreSQL, in a browser or in CI, and no control was run red. Real two-connection races and deadlocks were judged by reading only. `owner-clicks-unit-exchange` was read, not run; `unit-exchange-customize` does not start in my reading copy (a font package is not there), `unit-exchange-page` passes 5 of 5. The neighbours were read only where they touch bookings, units or numbers. The lane's own gates are not in the record yet.
