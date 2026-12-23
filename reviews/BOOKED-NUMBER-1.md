Verdict: ACCEPT
e0dac36e94fb93472318cc56d380adda7992d05d

Independent review, round 2. Only the packet's own commits after b03fa99fa (f9dec4987, aa1665499, 8d8be01c2, fd23850c0, e0dac36e9) and what the two merges of
packet/BATCH-257 changed by hand (only `ci.yml`). By reading, plus two small node scripts of my own (a model of the number check; a count of control texts
and shards). No database, no test run. Round 1 is kept as BOOKED-NUMBER-1.r1.md; its findings that held are not repeated.

## Blocking
None.

## The four questions
**1. B1 is closed at the cause.**
- "Not known" is exactly: a database refusal with code P0001 whose text begins `booking.`, or the packet's own `BOOKED_STOCK_UNAVAILABLE` (the type has no such
  read, or the unit vanished between two reads). `booking.endpointUnavailable` and a policy denial stay "withheld", as before, with no warning. Everything else is
  thrown: a lost connection, a timeout (57014), a serialization failure (40001), a missing row under STRICT (P0002), an answer of the wrong shape, a changed policy,
  a TypeError. The test proves two of these.
- A failed read inside a page does not spoil the reads after it: `ReadSnapshot.join` throws the open snapshot away and the next read opens a new one, on the same
  policy epoch or not at all.
- The right is checked before the "which work" refusal (`base:=` comes first in `platform.booking_availability`), so a person without the right does not learn
  that such a rule exists.
- The database does not depend on any of this. `booking_stock_keep` and `reservation_stock_keep` never call the availability read or the eligibility rules, so D-2 is
  refused whatever the page could say. The exceptions are the old ones (a stock count, the unit's own hand-over and return, `turned`).
- The new control takes the cure away and both named tests must fail for it. Its text occurs once.
**2. The rewritten number check means the same as the old one.** Compared clause by clause, and in a model: 400,000 random worlds, two companies, one or two unit
  types, one or two number fields, archived units, empty links, units out, case and spaces, shared numbers: 0 differences in what the list gets (all numbers) and 0
  in what the check counts (one number), 111,516 of the cases with a booked number. In words:
  a unit that is out goes only by the number of its stored hand-over; a renamed unit at home by its number now; each unit counts once for a number, so a lot with
  several booked units counts each unit and two units with one number count two; no number or an empty one gives nothing and the count alone stands; archived units
  and the state of a booking are still decided by `booking_stock_held`; company, tenant and environment are asked on the unit and again in `held`. The order
  of the USING values matches the places in the text. No lock, grant, search_path or owner changed; the REVOKE names the new signature, and no older function
  with six arguments stays behind (this migration makes it).
**3. One read for a page.** The reader is made new in `submitTaskStage` for every request, so nothing lives from one press to the next. Answers are kept by company and
  type and looked up by item and place; another type's answer cannot be taken. "Not known" is said only on lines whose item has a unit of the type that failed.
  All callers ask one after another. The names of bookings are kept only inside the same request of the same person and still come through that person's own queries.
**4. Claims against tests.** See notes 1 to 4: some words are wider than their tests, none hides a wrong quantity.

## Notes, not blocking
1. "A list of numbers never fails because of bookings" is a little wide: the booking engine's errors made in TypeScript (`booking.invalidAvailabilityBinding`,
   `...Answer`: no P0001) still end the page. I found no owner-built way to reach them. "A type without that read" has no test; only the eligibility rule has one.
2. The engine's own fault codes (`booking.evidenceMismatch`, `unsupportedBinding`, `invalidState`) now also read "could not be checked here". It is said on the page, so
   it is not silent, but nothing is logged: log the code once, or an operator never hears of it.
3. The cost of the check moved. It grew with the units BOOKED at the place; now every unit of that item there is made canonical, booked or not, as soon as one of them is
   booked. Measured only with 1,000 units, all booked (8.3 ms). By multiplication, not measured: about 2,500 units of one item at one place reach the limit
   of 20 ms a movement, with a single booking. "No index is needed at this size" is true for the measured size only. The same holds for each availability read of
   the type, which now makes the numbers of all units of the company canonical. Nobody has this today; list it.
4. After the rewrite only 2 of the packet's 8 controls and none of the 4 re-pointed ones were run again. Their texts still occur exactly once (counted), and the mutated
   lines did not change; the full run must show all 12 red.
5. `onePageBookings.lookUp` writes an empty entry for an item BEFORE its query. Two calls side by side, or a caller that catches a failure and goes on, would
   get "nothing booked" without a warning. No caller does either today. Write the entry after the query, or keep the promise.
6. A company whose only units of a type are archived answers nothing (`heldOf` takes the first unit that is not archived), so a number that is out on such a unit may be
   listed without the warning. The posting refuses it. The comment "an archived unit may still be out: it is asked about too" is true only beside a live unit.
7. The sentence under the number field is shown also where the item is not followed; it says "if", so it is true. A field with its own help text would hide it.
8. Still without a test, from round 1: two companies with the same number; two units that share one number; one unit with two number fields.

## Join notes for BATCH-259
- **Number.** Batch 258 (73b99c129) holds 0248 to 0253. This one becomes the next free one, 0254 or later, in the order of joining; UNIT-EXCHANGE-1 (2976baa94) also has a 0248. Rename in: 6 controls
  of BOOKED-NUMBER-1 and 4 of BOOKED-STOCK-1, the comments in `booked-stock-read.ts` (2) and `booked-stock-refusal.ts`, `posting-kernel-guarantees.md`, and
  `test/performance/booked-number-lines.ts` (it opens the file by name and says the number twice more). Then both schema snapshots again.
- **Live bodies it replaces, four:** `booked_stock_plan`, `booking_stock_keep`, `reservation_stock_keep`, `booking_stock_shown` (all last from 0242). New, four: `stock_number_key`,
  `booking_stock_numbers` (now SEVEN arguments), `booking_number_keep`, `booking_number_for`.
- **Batch 258 replaces none of them** (every function named in 0248 to 0253 listed by script), nor do GREEN-TAG-1 (88d578bd1: `booking_move_open`) and BOOKING-EDGES-1 (44162d458: only new functions). Both lanes
  are still moving: list their functions again at the join.
- **UNIT-EXCHANGE-1 replaces one of the same: `booking_stock_shown`.** The files differ, so git shows NO conflict for it. Whichever runs later must hold both: `exchanged` and `zone` from there,
  `reader`, `numbered` and the `numbers` key from here. If this one runs later unchanged, a unit's page loses the bookings it was exchanged on; if the other does, lists offer
  D-2 again and no refusal names the booking (the database still refuses).
- **With UNIT-EXCHANGE-1, `booking_stock_numbers` must also be narrowed**, still open: its first part takes EVERY consumed `out` grant of the booking and puts it on the unit held now. After A was
  exchanged for B, B carries A's number too. Take only grants of this unit (`a.source_entity_id, a.source_record_id` = `h.entity_id, h.record_id`) and add the same "no `back` with this leg"
  clause as in its `booking_stock_booked`. The text of the control `bn1-present-name-of-a-unit-out` spans these lines and must follow. Tests: exchange D-2 for D-3 and back; two units of one lot.
- **MERGE-RECORDS-1** (03a1ea1c7, now on 258) restates none of the four, and its `stock_movement_complete` (0255, line 750) now HAS the line `PERFORM booking_stock_keep(...)`: round 1's warning is
  answered at this tip. It takes 0254 and 0255, so this packet becomes 0256 if it joins after it. Keep `bs1-booked-unit-shipped` red against the body that is live at the end.
- **Trial merges.** With 258: conflicts in `ci.yml`, `expected-red-live-target.test.ts` (a count) and `pool-of-one.test.ts` (its shard line). With UNIT-EXCHANGE-1 also `component-registry.ts`,
  `db/schema.snapshot.json`, `posting-kernel-guarantees.md`. This branch has 256 shards in one matrix; 258 has two matrices of at most 250: take 258's `ci.yml` and regenerate, never by hand.
- New ways out that come with 258 (goods sent back by an owner-built document, 0250; the supplier's credit): try each with D-2 booked.

## Not verified
Nothing ran on PostgreSQL: not the tests, controls, timings, clicks or snapshots; the record's figures are taken as claims. My model tests the meaning of the two queries, not
the SQL text or its plan; its key is a stand-in for the canonical form. The snapshot was not recomputed. The full CI run is still to come.
