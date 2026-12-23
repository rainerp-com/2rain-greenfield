Verdict: ACCEPT
88445eeb29ee9169131add06bbdf0fd10b741d4f

Independent review, round 2 (round 1: LOT-SERIAL-2.r1.md, ACCEPT at `12dd5eaa5`). Read: `8408a3295`, `da9aa6fd3`, `d53e0eb52`, `88445eeb2`; the merge
of batch 254 has no hand-made code change. No database run; pure functions run on the reviewed tree with node.
UNITCOUNT and PGCOUNT are still blank in the record: the batch run supplies them (known, not a defect).

## Blocking defects
None. Both fixes owed are closed at the cause.

## The two fixes
1. **What fixes Tracking: closed.** I compiled the design with a unit conversion and listed every link to the item. Counted: movements, holds, lines of
   the built-in stock document and of a stock count, lines of an owner-built document that issues or receives. Free: owner-built order line, unit
   conversion, item alias; a bookable unit (effect `transfer`) by reading. The three examples are truly free, and tested.
   - **Never half numbered.** The list is only the early, polite refusal. The kernel itself refuses, under the item's lock, any movement that does not
     fit the mode, and any posting when an earlier movement disagrees with the mode (`enforceTrackingNumber`, `enforceTrackingHistory`). Movements and
     holds stay on the list. Two people at once: a posting waits for the edit or is seen by it; a draft made in the same moment without a number is
     refused when posted.
   - Not on the list, before or now: a drafted built-in goods receipt or shipment line (it holds the item as text, not as a link). It fails loudly at
     posting ("every movement names its tracking number").
2. **No silent cut: closed.** The reader reads all numbers at the place, lists 100, says the true total, and looks typed ones up by name. Run with the
   real functions: other case and invisible characters find the number; ticked and typed twice is refused; a held one says "is here, but it is kept
   for something else"; another place or company is "not on hand here", which is true. Take has a box for the others; Take by the assistant looks up in
   the ledger and names the line. Numbers named twice on Take are refused by their canonical form.
   600 serials: 569 ms is the record's figure, not measured by me.
3. **Renamed while out: genuine.** The unit D-3 is renamed D-1 while D-1 is in the yard; code that used the present name would be refused.
4. **Controls.** `tracking-any-link-is-history` and `numbers-past-the-list-not-looked-up` remove what they name and turn the named tests red for the right
   reason. All 82 controls on the changed files (and all of both LOT-SERIAL files) still match their source exactly once. Older tests were made
   stricter or follow the new earlier refusal; none is weaker.

## Notes, not blocking
1. `take-quantities.ts`, `takeQuantities`: a lot typed without "how many" is sent as 1 when the line figures could not be read at that moment (the check
   above it returns early). The slip is reviewed with its 1 before it posts. Cure: send no quantity for a lot, so the server refuses.
2. Serial `S-1` and `S-<invisible>1` on one shipment line pass the page's "here twice" check; the kernel refuses. Use the canonical form in `readNumbers`.
3. A serial really called `X = 2`, typed by hand, is looked up as `X` and called not on hand. Ticking it works.
4. `git diff --check` prints `stock-number-trace.ts:257` (trailing space). BATCH-257 asks for none.
5. Record line 4 is the branch line; the batch wants exactly `CI tier: pending full`.

## JOIN with BATCH-256 (`7b00e2a6a`), tried with `git merge-tree`
- Nine text conflicts: `ci.yml`, `composition-root.ts`, `component-registry.ts`, `surface-runtime.ts`, `package.json`, `composed-application-runtime.ts`,
  `expected-red-live-target.test.ts`, `golden-renders.json`, `reachability-producers.ts`. Keep `INVENTORY_WRITE_INVARIANTS` and `stockNumbers` in both roots.
- **Silent clashes:** migration 0237 (0237 to 0242 are used, MARK-SENT-1 comes first) and readers 147 `STOCK_NUMBERS_SURFACE_READER`, 148
  `STOCK_NUMBER_OPERATION_READER` (used to 152). Next free number each. "0237" also stands in `inventory-posting-service.ts:5135`,
  `stock-tracking-switch.ts:7`, ADR-0016, `posting-kernel-guarantees.md`, both records, two control paths. Shards 203, 205, 207, 211, 214: new ones from 252.
- **In the plain join, one untrue sentence to cure:** `reserved-unit-refusal.ts` names every order that reserves the ITEM. With D-1 reserved for SO-5
  and D-2 for SO-12, handing over D-2 says "reserved for SO-5 and SO-12". When `shortage.details.trackingNumber` is there, keep only rows whose
  `reservation_tracking_number` is that number (canonical form). Test with the two orders.

## BOOKED UNIT KEEPS ITS OWN NUMBER: too much for a join, a small packet of its own (say BOOKED-NUMBER-1)
Why: a new migration on the check that every stock movement passes, a second copy of the number's canonical form in SQL, four controls. It belongs in the
SAME batch, right after this one. Until then D-2 can be sold while booked; the hand-over then refuses loudly, and no figure is wrong.
**The record's list is partly wrong:** `currentReservedAtIdentity` and the `heldByNumber` loop must NOT change. The kernel may not read bookings
(BOOKED-STOCK-1's decision; it would need a new grant). `currentUnit` does not change either. The rule sits in SQL, at commit, beside the count, which stays.
New migration, after both (all functions internal, PUBLIC revoked, no EXECUTE grant). By reading; no line of SQL was run:
1. NEW `stock_number_key(v text)`: the SQL twin of `canonicalStockTrackingNumber`, IMMUTABLE: `normalize(v,NFKC)`; delete the characters below; every run of
   white space becomes one space (list the characters U+0020, 1680, 2028, 2029, do not trust `\s`); `btrim`; `upper(... COLLATE "und-x-icu")` (needed
   for ß to SS); `normalize(...,NFKC)`. To delete (checked in node against the real function over all assigned characters, 0 differences):
   `\u0001-\u001f\u007f-\u009f\u00ad\u034f\u0600-\u0605\u061c\u06dd\u070f\u0890-\u0891\u08e2\u115f-\u1160\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u2064`
   `\u2066-\u206f\u3164\ue000-\uf8ff\ufe00-\ufe0f\ufeff\uffa0\ufff9-\ufffb\U000110bd\U000110cd\U00013430-\U0001343f\U0001bca0-\U0001bca3`
   `\U0001d173-\U0001d17a\U000e0001\U000e0020-\U000e007f\U000e0100-\U000e01ef\U000f0000-\U000ffffd\U00100000-\U0010fffd`.
   Test: the pinned vector of `stock-tracking-binding.test.ts` through both, equal. If they differ, the booked number is silently not found.
2. REPLACE `booked_stock_plan` (0242 whole), three additions: in `links` a `number`, the header column whose `canonicalFieldId` is
   `op#>>'{block,roles,trackingNumber}'` (null for older setups); in `facts` a `trackingNumber`, the column of `inventory_movement_tracking_number`; in
   `reservation` a `number`, the column of `reservation_tracking_number`. A missing column stays null.
3. NEW `booking_stock_numbers(t,e,r,c,item,place) RETURNS TABLE(number text, held bigint)`, over `booking_stock_held` (unchanged). Unit OUT: the number of its
   stored hand-over, `a.reviewed#>>'{lines,0,trackingNumber}'`, by the same join as in `booking_stock_booked` (never the unit's present name). Otherwise
   the unit's own column from `links`. Both through `stock_number_key`; empty ones left out; grouped and counted (two units may name one lot).
4. REPLACE `booking_stock_keep`, after `IF s.held=0 THEN RETURN`: n := the moved row's number column. If n is not null and booked := `held` for n is above 0:
   left_n := sum of `quantityDelta` at this company, item, place and number, not archived. `left_n < booked` refuses `stock.numberHeldByBooking`, always.
   `NOT s.used AND NOT s.turned AND left_n < booked +` live reservations of n refuses too (matters for lots). Then the count rules as they are.
   Its exemptions stay: the unit's own hand-over and return, and a stock count (round 1's "a count of D-2 is refused" was wrong).
5. REPLACE `reservation_stock_keep`: select the reservation's number too; when it is booked and not `turned`, `left_n -` live reservations of n (this one
   included) `< booked` refuses the same way.
6. The refusal carries `trackingNumber` in its DETAIL (new small function or inline; leave `booking_stock_refuse`). `booked-stock-refusal.ts`: one sentence
   more, "Number D-2 is booked, or is out with somebody on a booking, so it is not free to take. Nothing was moved. ..."
7. The list still offers D-2. To leave it out with no new grant: `booking_stock_shown` gives `numbers` for each place, and `onHand` in
   `stock-numbers-read.ts` subtracts them through the person's own availability read (as `booked-stock-read.ts` does). Who may not read bookings still sees
   D-2 and is refused at commit. Words only; may follow later.
8. `stock_movement_complete`, `booking_stock_booked`, `_held`, `_left` stay. Four older controls move to the new file, same mutation: `bs1-promised-stock-taken`,
   `bs1-earlier-reservation-ships`, `bs1-reserved-unit-shipped` (keep), `bs1-order-reserves-booked` (reservation). `tenant-completeness` and both snapshots.
Test, from `stock-tracking-units.test.ts` (its `tool`, `book`, `start`, `back`): D-1 and D-2 in the yard, unit "d-2" booked. Refused by name: D-2 by sale, slip,
transfer, adjustment, reservation. D-1 sells. Hand-over of D-2 works; at the out place D-2 cannot be sold; renamed while out, still D-2; after return or
cancel D-2 sells. A unit whose number was never received: the count rule alone. An untracked item: `booked-stock` and `booked-stock-orders` unchanged.
Controls: number rule removed (sale); removed (reservation); present name used for a unit that is out; key without the case fold. Measure 100 lines with 1,000 units.

## Join with the others
- **SCHED-3A** (after this): add `('stock_tracking_switches','{principal_id}')` to its trigger list and widen its column test (`...|signed_by)$` misses
  `principal_id`). Restate `platform.stock_tracking_owner()` with `is_not_a_person` in place of `is_ai_employee`, and call it with a robot in "every place".
- **CREDIT-PART-1** (in 256): no shared function; the rest are lists. Test: a line shipped as two serials, one comes back, part of that line is credited once.
- **RETURN-PART-2** (`1a19111ee`): twelve files, among them `document-stock.ts`, its executor, `line-stock-draft.ts`, `take-quantities.ts`. `quantitiesOf` now
  gives a LIST of parts for each line and its `returnedLines` reads one text: read `[0].quantity`, refuse a second part. The number comes from the original
  movement, also when goods go to another place; show it on the return's rows. Test: two serials out, one back to another place, never twice.
- **MERGE-RECORDS-1** (`80ec8fb96`): `postMerge` lines carry no number, so a numbered item with stock is refused by the kernel, after the review. Say it before:
  different Tracking refuses; numbered stock refuses in words. `inventory-posting-service.ts` conflicts.
- **GREEN-TAG-1** (`d9cf59508`): it moved the Take read into `readTakePosition`, also used by `move-conditions.ts`: put the `tracking` column there and the ledger
  lookup stays in `draftTake`. Its readers 147 to 149 clash without a conflict. Test: a numbered unit returned with a check; a part take on an open repair.

## Not verified
No PostgreSQL test, control, typecheck or production build. The SQL above is a plan checked against 0242 by reading. The snapshots were not recomputed.
