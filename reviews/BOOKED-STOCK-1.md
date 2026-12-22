Verdict: REVISE
40220bb953d5ccafc329a637f2ba03b589619caa

First round, by reading only. Own commits after daac0dec8 (e6d07b053 to 40220bb95).
The refusal itself is sound: I found no door that ships a booked or out unit, and no lost clause in the migration.
Both blocking defects are in what the stock pages say. Neither changes stored stock or money.

## Blocking

1. One booked unit with an empty link takes the whole "Held by bookings" table away from everybody, with a false sentence.
   - Where: `0231` `booking_stock_held` second query returns a booked unit whose item or place is empty; `booking_stock_shown` passes it on as `held: true, itemId: null` (or `locationId: null`); `booked-stock-read.ts` `Held` asks for `z.uuid()` on both, throws, and `bookedStockRead` turns every error into `withheld`.
   - Reachable: UNIT-LINK-LATER-1 (in the base, batch 253) lets a type already in use be linked to stock with links that may be empty. Its own test books such a unit (`confirmedVisit(empty)`), and its form says no page can fill the link on a record that exists already.
   - Scenario: ten Tools, nine complete, one older Tool without a place, one booking on each. "Stock by location" and "Stock by item" show the owner "Whether bookings hold some of this stock is not shown to you." and no figure for any item. The refusal still counts the nine. So the page and the refusal give different answers, and the reason given is untrue.
   - Fix: a unit without an item or a place holds no stock anywhere: leave it out in `booking_stock_held` (both links not null), so refusal and page share the rule. Better still, name it on the page ("1 booked unit does not say which item or place it is").
   - Test: in `booked-stock.test.ts` or `unit-link-later.test.ts`, book one complete unit and one with an empty link; the table must still show the first. Keep "not shown to you" for a refused read only; a failure of another kind needs its own words.

2. "Free to take" is not free to take: it leaves out what sales orders and owner-built orders already hold.
   - Where: `booked-stock-read.ts`, `free = on hand - booked`; the column title is in `apps/web/src/booked-stock.ts`.
   - The stock engine also refuses a movement that eats into reservations (`FULFILLMENT_RESERVATION_SHORTAGE`, `inventory-posting-service.ts` about line 5222), and its own words for free are "on hand less what live reservations still hold" (`reservation-capacity.ts`).
   - Scenario: Yard has 5, one is booked, orders hold 4. The table says "Free to take 4". A slip for 2 is refused. Nothing is free to promise. Beside it "Available" says 1, which leaves the booking out. No figure on the page is right, and the record's limits name only the second fault.
   - Fix: subtract live reservations at that place as well (never below 0) and show them as a column, or rename the column to what it is ("On hand less booked"). With the first, the refusal's `freeAfter` should not be called free either.
   - Test: one booked, some reserved, read the row; a control that drops the reservations.

## Checked and found right

- Doors: every stock row comes from the one posting kernel and passes `stock_movement_complete` at commit. The check looks only at the sign and the place, so sale, owner-built slip, part take, adjustment, transfer, supplier return, receipt correction or reversal, workflow, assistant and import are all covered. Put back adds stock and is let through. A count is exempt on purpose; `stockCount` cannot be claimed by another door a person reaches.
- The booking's own hand-over and return are exempt by the consumed grant of that very transaction, tied to the company. The exemption cannot be borrowed.
- Stuck units: cancelled, lapsed and elapsed bookings hold nothing; a unit out late is still held (right). A record with a live booking cannot be archived (`require_record_archivable`), so nothing is stranded there. Bookings always have an end.
- Each unit counts once however many bookings. The held query and the sum on hand are both scoped by tenant, environment and company. Two companies sharing an item do not meet.
- Race: the posting and the booking engine both run at read committed. The unit's row is asked for with NOWAIT and what is held is read by a later statement, so a booking just committed is seen and one in progress gives "try again". Because the check never waits, I found no lock order that can deadlock. A booking that arrives after the shipment's check waits and then books a unit that is gone; its hand-over is refused, so nothing silent.
- Migration: `stock_movement_complete` is 0224 plus one line; `platform.booking_availability` (nine arguments) is 0091 with one RETURN changed; no other line differs. Security definer, search path and existing grants stay. The three new functions are revoked from PUBLIC and granted to nobody.
- Claim 6 by my own arithmetic: 7 days x 30.00 = 210.00. On two records 4.5 days are 5 started days, 150.00, and 2.5 days are 3, 90.00; together 240.00.
- Controls: the five originals occur once and each removes what it names. The four re-pointed older ones keep their mutation. No other control still names the old bodies. No older test is weakened.

## Not blocking

- The stated limit on sales reservations is safe for the books but does trap a rental, and the record understates it. A reservation of a booked unit also refuses the **Hand over**, not only the Return, because both pass the same reservation check. Unit booked for Monday, a colleague's order holds it on Friday: the sale is refused "booked" and the hand-over is refused "reserved". The way out is to release the order's hold, which the person at the counter may not be allowed to do, and an unrecorded Return keeps the time running. It was so before this packet. Next slice: refuse (or warn on) a reservation beyond on hand less booked, and never at an "out" place. Correct the record now.
- Cost: the check reads the whole released plan before it looks at the sign, so receipts pay too, and about three times over where units exist. By the record's own 15 ms and 45 ms a 100-line document takes 1.5 s or 4.5 s longer at commit while it holds the stock locks others wait at most 15 s for. Read the plan once for each transaction and look at the sign first. Not measured by me.
- History: `a.transaction_id::text = sourceId` cannot use an index on the transaction, so each outgoing line reads every hand-over and return the tenant ever made. Compare as uuid. The sum on hand is read only when something is held.
- The page asks for each unit one by one (up to 96 reads, plus 6 availability reads) on every load of both lists. Above 96 units it shows no table at all, so a company with 100 units never sees one there. Stated in the record, but a read by item and place in one call is the real answer.
- "Not shown to you" is also untrue for a type with eligibility rules, where the owner reads it too (stated in the record).
- Two booking roles of one unit type with different place links would count a unit at both places. The form links all roles of a type together with the same links, so I could reach this only with a hand-made design. `DISTINCT ON` the unit would close it.
- The availability answer now also says that a unit is out, and gives its item and place IDs, to anybody who may read units and availability, the assistant included. No customer or booking is named. The refusal names nothing. Acceptable, but 0080's comment "never ... state" no longer holds.
- When less is on hand than booked, the page shows 0 free and does not say that something is missing.
- The comment "LINE-OWED-1: what each stock line ordered" in `component-registry.ts` now sits above the wrong function.

## Tests and controls that are missing

- Transfer, adjustment, supplier return and receipt reversal of a booked unit (the record admits the first two), the exempt count, and one refusal in a company with stock accounting.
- A second company that shares the item, with a control that drops the company from `booking_stock_held`. The race test holds only a row lock; one real Hold in progress would prove more.

## UNIT-EXCHANGE.md

- Sound and generic: one record for each unit, an exchange inside one booking, no hour billed twice because both legs share one instant. The day charged on two records is put to the owner, not decided.
- Its first slice (a unit that is not stock) is the right order to build but does not help the rental set up here, whose units are stock and refuse the exchange. Slice 2 is what closes gap (b); charter both together.
- Slice 2 must also change `booking_stock_held`: with two "out" grants on one booking it would choose one of them at random. The note names 0231, which is right.

## Join notes

- Batch 254 (badbefd9f): 0231 to 0236 are taken there, shards up to 219 too. I searched all six: none restates `stock_movement_complete` or `booking_availability`, so this packet's bodies are not from an older version and theirs do not undo it. Renumber this one after them, then re-point its three SQL controls and the four older ones (X22 three, X18 one): 254 still names 0224 and 0091 for those. Both change `inventory-posting-service.ts`, `plain-refusals.ts`, `component-registry.ts`, `surface-runtime.ts`, the composition roots, the schema snapshot and the classified-control count.
- BOOKING-EDGES-1 and GREEN-TAG-1 both carry the same `0231_booking_booked_record.sql`: a number clash only. Its rule for a live booking is the same as here, except that it leaves out outages. Outages need a class, and a type in a class cannot be linked to stock, so the answers agree today; add the same exclusion to stay equal.
- BOOKED-STAGES-1 has its own 0231 to 0235 and restates neither function. Its stage limit must cover the exchange when that is built.
- LOT-SERIAL-2 has no branch on origin yet. If it replaces `stock_movement_complete` it must start from this body. Held must then be counted by serial: a unit with a number holds that number, not any one of the item.
- THREE-IN-ONE-1 has moved on to 2d9771a8b, which fixes the order-of-places failure named in the record.

## Not verified

No test, control or timing was run. The 15 ms figure, the browser page and the enrolled company are the record's word.
