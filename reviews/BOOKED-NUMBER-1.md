Verdict: REVISE
b03fa99fa2b3395f15baaf03f8ae727c6e5d1121

Independent review, round 1, of `git diff 0d0a931ef..b03fa99fa` only. By reading, plus one model of my own in node; no database, no test run.
The SQL is sound: I found no wrong quantity, no lost clause, no wider right. One defect blocks. It is LOUD, not silent: a page that
worked before stops working in a business that uses one setting Customize offers. The fix is a few lines; round 2 can be short.

## Blocking
**B1. One "who may use it" rule on a bookable type breaks every form that lists lot or serial numbers.**
`packages/postgres-provider/src/booked-stock-read.ts`, `bookedNumbersRead.at` (only `isDenied` is caught, everything else is thrown), called
without a catch by `stock-numbers-read.ts` `onHand` (`const booked = await bookings.at(...)`).
- `at` asks the availability read without a work record. `platform.booking_availability` (0091, restated in 0242:284-286) RAISES
  `booking.eligibilityWorkRequired` for any type with a `declareResourceEligibility` rule, required or only advisory. `isDenied` knows
  `booking.endpointUnavailable` alone. BOOKED-STOCK-1's record already named this limit ("A bookable type with rules on which work may use a unit
  says 'could not be worked out here'; the refusals still work"): there the read ended in `status: 'failed'`. Here nothing catches it.
- `at` walks EVERY type whose units are stock, whatever item is asked. `loadNumbers`, `loadOneNumber` and `onLines` do not catch either, so the
  request ends in `app-server.ts` `failedPage` (500).
- Example: Tool is a bookable type that is stock, with a rule "Tool's class = Visit's class", and one Tool exists. Paint is followed by lot and
  nobody books it. A person opens the order, presses Ship and chooses the place: an error page. Ship, Take and each other number form stop, for all
  followed items. On the base 0d0a931ef the same page works. Nothing in Customize refuses the two together
  (`booking-rules.ts`, `booking-slot-stock.ts`).
- Expected: the booked numbers are an addition to the list, never a condition for it. A failure for one type means "not known" for that type; the
  list is shown and the database still refuses D-2. Better still: also give the totals for such a type (they do not depend on the work), so D-2
  is left out there too. `availabilityOf` throwing `BOOKED_STOCK_UNAVAILABLE` for a type without that read goes the same way.
- Test: a unit type with an eligibility rule and one unit; `stockNumbers.onHand` for another followed item answers its numbers, the Ship page
  opens, D-2 is still refused at the posting. A control that lets the error through again.

## Owed in the same round, not blocking by itself
**S1. The list asks again for every line.** Each `onHand` reads the unit list and the whole company's booked stock; the record measures 155 ms for one.
`loadNumbers` and `onLines` run one after another per row (up to 100), and Prepare does it twice (before the check, and for the page). 40 followed
lines: about 6 s for the page and 12 s for a press, by multiplication, only in a business with bookable units. Read once for each page and company.

## What I checked and what held
- **Against the live bodies.** `booked_stock_plan`, `booking_stock_keep`, `reservation_stock_keep`, `booking_stock_shown` were last defined in 0242;
  nothing in 0243 to 0247 restates them. Compared line by line: every clause is there. `links` was DISTINCT and is now GROUP BY the same four
  values, so the count of held units cannot change. `stock_movement_complete` (0242), `booking_stock_booked`, `_held`, `_left` are not touched.
- **Rights.** CREATE OR REPLACE keeps owner and grants; search_path pinned in all eight; the four new ones are revoked from PUBLIC and granted to
  nobody; only `reservation_stock_keep` is SECURITY DEFINER, as before. `booking_number_for` asks the same tables and conditions as
  `booking_require_permission`.
- **Empty and odd values.** No column, NULL or empty number: the count alone. Key: same steps in the same order as the TypeScript; the
  list of deleted characters is spelled out. A character newer than PostgreSQL's ICU falls back to the count, as the record says.
- **Without bookings or numbers.** `held=0` returns before the number is read; a movement without a number skips the new call.
- **Renamed while out, two actions with two number fields, a second booking while out.** Right by reading: the stored hand-over decides;
  a number of one unit counts once; a unit that is out keeps nothing at home until it is back.
- **My model.** The two SQL rules and the kernel's own number rules written out in node, against a plain promise ("what was free when it was booked
  can be handed over and brought back"). 4.5 million random histories, 63 million steps tried, serials and lots, units with and without numbers, two shelves
  and the out place; sell, transfer, reserve, ship a reservation in parts, book, cancel, hand over, return, count, rename: 0 booked numbers
  gone, 0 refusals the plain rule does not ask for. When units that share one number were let in, the only broken promises were theirs
  (named limit). Moving a booking, supplier return and job take are the same negative movement here. The model tests the rule, not the SQL text.
- **Two connections.** The unit rows at that item and place are locked FOR SHARE NOWAIT before the numbers are read, and each statement in a
  VOLATILE function sees what is committed by then: book first, the posting sees it or says "try again"; post first, the booking waits. No
  new lock, no new order, so no new deadlock. A rename at the same moment meets the same lock. Naming runs after `invoke` was rejected, so its
  transaction has ended; it needs no more connections than `invoke` itself needed.
- **Cost of a posting.** 2.8 ms is believable and is not a constant: held units are read a second time and each number at that item and place is
  made canonical, so it grows with the units BOOKED THERE (50 at the yard in the measurement), not with the numbers there: a free number stops
  before its stock is summed. 100 lines with that shape: about 0.3 s. With 1,000 booked units of one item at one place I expect near 25 to 30 ms a
  movement, over the brief's 20, and 100 lines about 3 s more. Nobody has this today; list it, and pass the held rows on instead of reading them twice.
- **What a stranger learns.** Without the right to read bookings: "is booked, or is out", no name, no day. With it but without the right to the
  record: the day and "a record you may not see"; that person can read the same busy hours in the availability read. The error details carry
  counts, no record.
- **Other days.** The decision is right and the words are true: 0242 keeps a unit for any booking whose hours have not passed, and the sentence
  gives the day of the first booking that keeps it. It departs from the brief ("moved ... frees D-2") and the record says why.
- **Controls.** All 7 new and 4 re-pointed texts occur exactly once in their file (counted by script), as do the texts of older controls left on
  0242, whose functions are still the live ones. The re-pointed ones keep their mutation. Each new one removes what it claims.

## Notes, not blocking
1. "A record you may not see" is also said to a person who may see it: when the record has neither a `_name` nor a `_number` field, has an empty name,
   is archived, or its read failed. Say "for a record that could not be named here" unless the right is really missing (`work` absent).
2. A unit whose record names another place than its stock (D-2 moved to the van by a transfer, the Tool still says yard) keeps nothing at the
   van: D-2 can be sold from there while booked. 0242 has the same limit for the count; the claim "D-2 is not sold ... while it is booked" needs it said.
3. Renaming a booked unit to a number another booking keeps is not refused, and the first of the two to be handed over takes it.
4. `turned` skips the number check of a new hold. Not reachable today (a step's hold on a followed item is refused, `line-stock-hold.ts:937`).
   It becomes reachable the day such holds carry a number: then judge the number whatever `turned` says.
5. When every number at a place is booked, the Take form says "no lot or serial number is free" and offers no box, so nobody can type D-2 to see why.
6. `serving-gateways.ts` `#naming` asks the route for every error of every operation, outside the `try`: if that fails, the person gets that error in
   place of the refusal. Look at the code first, and put the route inside the `try`.
7. `booked-stock-refusal.ts` points to `booked-numbers.ts`; the file is `booked-number-refusal.ts`.
8. The availability answer now lists every booked number of the type with no limit, on every availability read of that type.

## Controls and tests missing
- B1's test and control. A control that the check is by company (two companies, one shared item, both hold D-2). One for the first day named.
- Two units that share a number, and one unit with two number fields: said in the record, no test. Receipt reversal and counter sale: named there.

## Join notes
- **UNIT-EXCHANGE-1, the important one** (1343c838f; its own 0248). BOTH restate exactly one function: `booking_stock_shown`. Whichever comes later must hold
  both additions (`exchanged`/`zone`, and `numbers` with `reader`); git shows no conflict because the files differ. It also restates
  `booking_stock_booked` (this packet calls it) and gives one booking SEVERAL consumed `out` grants. `booking_stock_numbers` joins every `out` grant of
  the booking to the unit it holds NOW, so after A was exchanged for B it returns A's number too, as a second booked number of B; for a lot
  it counts two. Add there: the grant's unit is this unit (`a.source_entity_id, a.source_record_id` = `h.entity_id, h.record_id`) and the same "no `back` with
  this leg" clause as in its `booking_stock_booked`. Test: exchange D-2 for D-3 and back; at each step the unit in the yard sells and the other does
  not; the same with two units of one lot; the list at the out place shows one number.
- **BATCH-258** (6a683b6d7): this migration becomes 0252, UNIT-EXCHANGE's 0253 or the reverse. Re-point in both evidence files (11 controls), the comments in
  `booked-stock-read.ts`, `booked-stock-refusal.ts`, `posting-kernel-guarantees.md`, `booked-number-lines.ts` (it opens the file
  by name). No function in common. Trial merge: conflicts only in `ci.yml` and `expected-red-live-target.test.ts` (count). No reader rung here.
  Shards 212 and 250 are shared with older files, no clash; 212 goes to about 420 s of estimates. New ways out to test with D-2 booked: its send back from an
  owner-built document (0250) and taking goods back; both write ordinary movements, so the check applies.
- **MERGE-RECORDS-1** (4440868f1): its 0238 restates `stock_movement_complete` from before 0242 and has NOT the line `PERFORM booking_stock_keep(...)`. Joined as
  it stands, it switches off every check of booked stock, count and number, for every business. It must carry the line and re-point
  `bs1-booked-unit-shipped`. A merge of an item with booked units moves stock out, so it will then be refused: say that before the review.
- **BOOKING-EDGES-1** (ad62bc261, PARTIAL, round 5 under way) and **GREEN-TAG-1** (eaca792fa): no common function. Who HAS a unit is now a row in
  `platform.record_holds`, not a booking, so D-2 in a check or repair is still free to sell; if that is to change (HELD-STOCK-1), extend `booking_stock_booked` and
  the numbers follow, but the words "is booked for" must not. Both edit `ReleaseRoutingOperationGateway`: keep `#naming` in `invoke` and `invokeTogether`.
- **PART-FOR-JOB-1** (9e9fccdd5): touches `line-stock-hold.ts` and the arrival; holds on followed items are still refused there. See note 4 before it lifts that.
- **The base** needs `receive_lines_numbers` in the expected list of `test/unit/canonical-model/surface-composition.test.ts`; that is LOT-SERIAL-2's.

## Not verified
Nothing ran: no PostgreSQL, control, typecheck, browser or timing. B1 is read from the code on both sides, not reproduced. The two spellings were compared by
reading, not against PostgreSQL's ICU. Snapshot not recomputed. The figures for 40 and 100 lines and 1,000 bookings are multiplied from the record's own.
