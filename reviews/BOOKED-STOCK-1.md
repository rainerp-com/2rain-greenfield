Verdict: ACCEPT
473c867c59bb3d13c89f77a120d9e0c0e37f1b2d

Round 2, by reading only. Own commits after 40220bb95 (425181115 to 473c867c5) and the two merges' hand edits. Round 1 is kept as BOOKED-STOCK-1.r1.md.
Both blocking defects of round 1 are closed at the cause. I found no silent defect of medium or higher severity.
One new fault came in with this round. It is loud (a refusal, nothing moves), so by the rule it does not block, but it breaks claim 6 for owner-built records. Fix it at the join, with a test: F1.

## Round 1, closed
1. Empty link: `booking_stock_held` leaves out a unit without an item or a place, so refusal and page share the rule. The unit is named under the table. "Not shown to you" is now only for a refused read; any other failure has its own words. The test in `unit-link-later` fails without the fix (the control expects `"status":"failed"`).
2. "Free to take" is on hand less booked less reserved, never below 0, and the slip obeys the same figures (`heldByBookingAndOrders`). Without the right to read reservations both cells say "Not shown to you" and nothing is called free.
3. Ruling (3), an order cannot reserve booked stock: a trigger at commit, on the two tables where the command names the reservation. Sales Reserve writes the first, an owner-built hold the second. I found no third way to make a live reservation.
4. Ruling (4), cost: plan read once for each transaction, sign first, grant found by uuid. See F3.

## F1. Fix at the join: stock an OWNER-BUILT record already holds is refused where a sales order ships
- Where: `0231` `booking_stock_left` (`used`) and `reservation_stock_keep`; the hold code is `line-stock-hold.ts`, `applyLineStockHoldRelief`.
- Why: a sales shipment marks its reservation "consumed" or "partially consumed", both in the list `live`, so `used` is true. An owner-built slip marks the hold **released**, not in that list, and writes what is left as a **new** active reservation. So `used` is false on a full take, and on a part take the new row is judged as a promise made now.
- Scenario A: 5 on hand, a job holds 2, a sales order reserves 3, then one unit is booked. The job takes its 2: refused (3 < 1 + 3). In the same state the sales order ships its 2 (`booked-stock-orders`, third test).
- Scenario B: 5 on hand, a job holds all 5, then one unit is booked. The job takes 1, 2 or 4: refused each time ("This stock is booked ..."), because the rest is held again. "Take less" does not help. A sales order may ship up to 4.
- At 40220bb95 these takes went through. Only over-promised stock is affected (booked after it was held); with 4 held, 1 booked and 5 on hand a part take works.
- Claim 6 ("a reservation made earlier ... still ships") and the comments in 0231 are therefore untrue for owner-built records, the kind this program builds on.
- Fix: count a hold released in this transaction at this item and place as `used`; do not judge the new row when it is the rest of such a hold.
- Test: A and B through a slip of a record that holds; still refused: a take that leaves less than the booked units. A control that drops the new clause.

## Checked and found right
- Figures by my own arithmetic: 5/1/0 gives 4 free; 5/1/4 gives 0; 1 on hand, reserved and booked at once gives 0 (both kinds count, floor at 0); 2 given back, 2 free, the third refused. A unit with several bookings counts once. Out: at its out place. Returned, cancelled, lapsed, or over without hand-over: nothing. A booking still to come counts, as stated. In two places: the record's own place, stated as a limit.
- Hand over and Return stay exempt through the consumed grant of that very transaction. What can stop them is the older reservation check, which now names the order, read with the person's own rights; else "an order you may not see".
- No leak: the totals come only after both permission checks, for the company of the unit asked about. Names are read one by one with the person's own rights. The refusal names no record.
- Doors: transfer now has a test in both directions. Supplier return and receipt reversal pass the same check, without a test (stated). A count is exempt on purpose. A put-back that holds again is let through on purpose.
- Race: "written by this transaction" is `age(xmin)<=0`, which a later transaction could imitate. It cannot here: sale, slip and hold all take the stock locks right after BEGIN, before any row is written. The unit's row is asked for with NOWAIT, so no deadlock.
- Migration: compared line by line. `stock_movement_complete` is 0224 plus one line; the nine-argument `booking_availability` is 0091 with one RETURN changed. Definer, search path and grants stay; the eight new functions are revoked from PUBLIC and granted to nobody. An owner's own type called "Reservation" is `custom_...` and cannot match the name patterns.
- `fulfillment-lifecycle.ts` ends the round unchanged.
- Journey `three-in-one-one-unit`: part 1 is untouched. In part 2 on hand 1 and owed 0 stay asserted, the sale is refused in words, and the hand-over is done. The only assertion gone is the hand-over's refusal, whose cause is gone. The watch is off only around the one refused press.
- Controls: all ten originals occur once and remove what they name. No older control was weakened.

## Not blocking
- F2. The **production build** (ROUND-254, every lane since 19:57Z) is not in the record. By reading, every new exported function states its return type, so I expect it green. Run it at the join.
- F3. The 100-line figures (3.4 s to 0.67 s, and 0.88 s to 0.45 s) come from no script in the repo, and the record does not say how many units or bookings there were. "Many bookings" is not measured. For each outgoing line the first query of `booking_stock_booked` reads every unit that is out in the company and only then filters by item and place: 1,000 units out and 100 lines are 100,000 index reads at commit. Measure with several hundred out, or read the held units once for each transaction.
- F4. Claim 6 is too wide for sales orders as well: one unit on hand, reserved, then booked, cannot ship (0 < 1). That refusal is right; the sentence is not.
- F5. No test now refuses a **shipment** of a booked unit. In `booked-stock.test.ts` `sell` is stopped at Reserve, one step earlier. Add: one on hand, reserved, then booked, ship: refused, nothing moved. The claim text of `bs1-booked-unit-shipped` ("a sale takes it") should say "a transfer".
- F6. The limit "a slip that uses up its own record's hold AND takes more is judged against the bookings alone" is not what the code does for owner-built slips: they are judged against both. Rewrite it with F1.
- F7. The list pages may do up to 50 x 3 reads and 100 name reads, one after another, on each load. Fine for a few places, slow for a large fleet.
- F8. With bookable units set up but nothing booked, a slip can still answer "try again" while somebody edits the unit's record. Claim 3 says every refusal stays the same.
- F9. A hold of an owner-built record is named "reservation <number>", which the person cannot look up by the record's own name.

## Join notes
- BATCH-255 (96f793d99, now 4d2f6d9de) ends at migration 0239 and shard 242. This one takes the next number and new shards for 208 and 209. Re-point its seven SQL controls and the four older ones (X22 three, X18 one). No migration in 254, 255, BOOKING-EDGES-1, GREEN-TAG-1, LOT-SERIAL-2, SUPPLIER-CREDIT-1 or RETURN-PART-2 restates `stock_movement_complete` or `booking_availability`: nothing is undone either way.
- Text conflicts with 96f793d99: `ci.yml`, `package.json`, `pilot-composition-root.ts`, `component-registry.ts`, `plain-refusals.ts`, `surface-runtime.ts`, `expected-red-live-target.test.ts` (count again), `reachability-producers.ts`. Regenerate the schema snapshot.
- THREE-IN-ONE-1 `three-in-one-one-unit`: it merges by itself. 255 has the old part 2 on shard 235; the new part 2 must win and the shard line stays 235. If the old text stays, it goes red. Part 1 goes red when BOOKING-EDGES-1 joins; that lane rewrites it. Row N9 of the THREE-IN-ONE-1 record is then closed.
- BOOKING-EDGES-1 and GREEN-TAG-1 restate only `booking_move_open`. Their rule for a live booking is the same except that it leaves out outages; add that to `booking_stock_booked`. GREEN-TAG-1 also edits `booking-capability-executor.ts`.
- LOT-SERIAL-2 refuses an owner-built hold of numbered stock. A booked unit with a number must then hold that number, not any one of the item; today only the count is compared. It also edits `fulfillment-capability-executor.ts`.
- SUPPLIER-CREDIT-1: goods sent back to a supplier leave stock through the same check and words; add the missing test there.
- RETURN-PART-2 lets goods come back to another place. A put-back's new hold is let through only when goods came in at that same item and place in the same transaction; test the other place together with F1.

## Not verified
No test, control, timing, page or build was run. The gate counts and times are the record's word.
