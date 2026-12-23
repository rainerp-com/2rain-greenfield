# BOOKED-NUMBER-1 — a booked unit keeps its own lot or serial number out of sales, not only one of its kind

Status: BUILT (joined by batch 259; full CI green there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51330596446
Branch `packet/BOOKED-NUMBER-1` from `packet/BATCH-257` 8226b1899, merged up to 287962af9. Critical: every stock movement and reservation passes the changed check. **Migration 0259**, numbered by batch 259 (0248 in the lane). No table, permission, role, table grant or EXECUTE grant; no reader rung, change kind, dependency or AI exception.

## Start
- **Exists.** 0242 keeps back a COUNT of booked units at commit (`booking_stock_keep`, `reservation_stock_keep`). LOT-SERIAL-2 gives every movement its number.
- **Missing.** With D-1 and D-2 in the yard and D-2 booked, D-2 could be sold; its hand-over was then refused.
- **The review's plan, checked against the live bodies** (none restated after 0242), with these changes:
  1. `links` stay one row for a unit type; its number columns are a list. As the plan had it, a type whose two actions name different fields would be counted twice.
  2. A fourth function is replaced, `booking_stock_shown`: without it no list could leave D-2 out and no refusal could name the booking. Four new ones, not two: the key, the numbers, the check, and which booking it is.
  3. The booked-for record is given only to a reader who may read its type (the permission the booking was made under); its name then comes through their own queries.
- **Slice.** All of the brief. The kernel's own places did not change.

## Claims
1. D-2 is not sold, shipped, transferred, adjusted away, sent back to the supplier, taken by a job or reserved for an order while it is booked; D-1 is. Hand-over and return of D-2 work; a stock count of it stays allowed.
2. A unit that is out is kept under the number its hand-over moved, whatever it is called now. Otherwise the unit's number now counts, so a rename moves the promise.
3. Of a lot, one for each booked unit stays, beside what orders reserve of that lot. The rest goes.
4. A unit without a number, with a number never received, or of an item nobody follows keeps back a count, as before.
5. The refusal: "Number D-2 is booked for Smith from 2026-12-23 09:00, so it is not free to take. Nothing was moved. ..." A reader without the right to the record reads "a record you may not see"; one who may not read bookings gets the sentence without name or day.
6. Lists of numbers leave D-2 out, say "1 more is booked and not listed. Type one to see for what.", and give the reason when it is typed. Who may not read bookings is still offered D-2 and is refused at the posting.
7. A list of numbers never fails because of bookings. Where the bookings of a type cannot be read, the numbers are listed, the page says "Bookings could not be checked here, so a number listed here may be booked. A booked number is refused when you post.", and the database refuses D-2.

## Review round 1 (REVISE at b03fa99fa)
- **B1, true.** With a rule on which work may use a Tool, Ship ended in "Your app is not available", also for Paint, which nobody books, and Take in a 500. Reserve asks the same list; it was not reached on the reviewed code, and opens now. Reproduced on PostgreSQL on the reviewed code first (`booked-number-unread`, 4 of its 5 cases red). The booking engine's own refusals, and a type without that read, now mean "not known" for that type only; a lost connection or a mistake in the program stays an error (tested).
- **One read.** A page or a press reads the bookings of a type once, however many lines; only types with a unit of an item on the page are asked. 40 lines with 40 booked numbers typed, 1,000 units booked: opening Ship and preparing it take 4.22 s together, 3.68 s without the booking read: 0.54 s for both.
- **1,000 booked units at one place.** The number check added 20.9 ms a movement, over the limit. The units of the item are now found through the item's index and compared by number before their bookings are joined: 8.3 ms on a quiet machine, 9.25 ms in real postings on a busy one. No index on the number itself: at this size it is not needed.
- **Two units with one number.** Said under the number's own field on the form that makes or changes a unit. Not refused there: two people saving at once would need a new rule in the database on every owner-built type.
- Also corrected: a file name in a comment (note 7). Notes 1 to 6 and 8 are listed below, as ruled.

## Decisions
- A booking moved to OTHER DAYS still keeps D-2, and the words give the new day: 0242 already keeps a unit for a booking still to come, and a sale is for good. Cancelling, booking another unit instead, or giving the unit another number frees it.
- The engine's `swap` stays refused for a unit that is stock (0221). "Swapped" is proved as cancel and book another.
- A booking made after D-2 was sold is not refused (a unit whose number was never received can be booked today); its hand-over is, and it can be cancelled.
- The naming read runs after the refusal, in `ReleaseRoutingOperationGateway`; if it fails, the plain refusal stands.

## Controls
`BOOKED-NUMBER-1.expected-red.json`: `bn1-booked-number-leaves`, `bn1-booked-number-reserved`, `bn1-present-name-of-a-unit-out`, `bn1-lot-kept-beside-orders`, `bn1-key-keeps-case`, `bn1-booked-number-offered`, `bn1-work-told-without-right`, and new in round 1 `bn1-unread-bookings-stop-the-list`. Re-pointed to 0259, same mutation: `bs1-promised-stock-taken`, `bs1-earlier-reservation-ships`, `bs1-reserved-unit-shipped`, `bs1-order-reserves-booked`. All ran here before the review. In round 1 the new one and `bn1-present-name-of-a-unit-out` (its text moved, same mutation) ran again: both red for the declared reason, restored, green again.

## Gates
- **Round 1, on this code:** PostgreSQL, 0 failed: `booked-number-unread` 6 (new), `booked-number` 16, `-key` 1, `booked-stock` 5, `booked-stock-orders` 12, `unit-link-later` 1, `unit-stock-custody` 17, `take-quantity` 9, `put-back-numbered` 1, `put-back-part` 6, `stock-tracking-take` 3, `-documents` 8, `-clicks` 7, `-units` 3, `-many` 3, `-trade` 14, `line-stock-hold` 8, `booking-availability` 7, `booking-serving` 5 (3 skipped by their own condition); on C.UTF-8 `migrations` 10, `trust-substrate` 3; the replay snapshot, generated again, is unchanged. Unit and integration files that touch the changed code: 794 of 794 (one of them, a check that wants a committed tree, ran again after the commit). Architecture 403 of 409, the same six as below. After the merge of 287962af9 again: `booked-number` 16, `-unread` 6, `stock-tracking-upgrade` 1, the page budget 1, the build, the typecheck and the shard test. That merge put `pool-of-one` in shard 212, which went over its time; `pack-postgres-shards` moved it to 203. Typecheck and the production build 0; eslint, prettier, `regen-shared --check` clean; `expected-red validate` OK (5481). `db/schema.snapshot.json` regenerated on C.UTF-8: three functions of this packet differ. The lines below are from before the review.
- **PostgreSQL**, 0 failed: `booked-number` 16 (new, with the Chromium journey; run again after the last merge), `booked-number-key` 1 (new), `booked-stock` 5, `booked-stock-orders` 12, `unit-link-later` 1, `stock-tracking-units` 3, `-many` 3, `-take` 3, `-trade` 14, `-clicks` 7, `-documents` 8, `unit-stock-custody` 17, `-books` 7, `-costs` 10, `-publish` 1, `put-back-numbered` 1, `pool-of-one` 3, `generate-pool` 8, `approve-together` 1, `line-stock-hold` 8, `booking-availability` 7, `booking-serving` 5 (3 skipped by their own condition), `fulfillment` 1, `inventory-posting` 19; on a C.UTF-8 cluster `migrations` 10, `trust-substrate` 3 (both are red on en_US.UTF-8 by the order of the snapshot).
- **At once:** six rounds of booking D-2 against posting it away; both orders are met every run, exactly one gets D-2, the loser reads why, nothing hangs.
- **Cost.** 600 serials at one place, 100 booked, 50 of them out: a slip of 10 lines posts in 220 ms against 192 ms under 0242, so 2.8 ms more a movement (limit 20). The page's list of numbers: 155 ms.
- `tsc` (5120 MB) 0; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK (5480 entries). Schema snapshot regenerated on C.UTF-8: only this packet's functions differ. The replay snapshot, regenerated before the merge, was unchanged.
- **Unit and integration files that touch the changed code** (49): 688 of 690. `record-import-task` was red only because the tree held an uncommitted record, and is green since. `canonical-model/surface-composition` ("the composed pages declare alerts...") expected a list without `receive_lines_numbers`; BATCH-257 f903acc18 added that line, and it is green since the merge.
- **Architecture:** 403 of 409; the six need a real docker or a user who is not root.

## Not verified
Full CI and hosted runners. The staff ERP with separate database logins (the clicked journey runs on the local demo company). Counter sale and receipt reversal of a booked number (the same check, no test of their own).

## Limits and follow-ups
- **Two spellings.** The number's canonical form exists in TypeScript and in SQL. Compared here over all 297,333 assigned characters: 93 differ, all letters or digits that Unicode added in 2024 or later, which PostgreSQL 16 does not fold yet. Such a unit keeps a count, not its number. The committed test compares hard cases and settled blocks.
- Two units of one item with the same serial both keep that number; only one can be handed over (said on the form).
- A unit that is out and was given another item meanwhile: the old item's list may still offer its number; the posting refuses it.
- From the review, not changed: "a record you may not see" is also said when the record has no name or could not be read; a unit whose record names another place than its stock keeps nothing there; renaming a booked unit to a number another booking keeps is not refused; `turned` skips the number of a new hold (not reachable today); with every number booked, Take offers no box to type one; `#naming` looks up the route outside its `try`; the availability answer lists all booked numbers.
- **Join.** `booking_stock_numbers` has a seventh argument (`wanted`). UNIT-EXCHANGE-1 restates `booking_stock_shown`: the later one must hold both additions, and must narrow the `out` grants as the review says. MERGE-RECORDS-1 must keep the line `PERFORM booking_stock_keep(...)`.
- A sales shipment that uses its reservation of one lot and takes more of another at the same place is judged against bookings alone, as 0242 does.
- "Available" on the item's page still does not subtract bookings (0242's follow-up).

## Test it yourself
In a company with "Track lots and serial numbers" on and "Bookings that move stock" set up: receive serials D-1 and D-2 of one item. Make a Tool called D-2 with that item, and book it on a Visit. Open a sales order for one and press Ship: only D-1 is listed. Type D-2: you read for whom and since when it is booked. Ship D-1. Hand D-2 over and take it back: both work.
```
export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH
node --import tsx --test test/postgres/booked-number.test.ts       # every way out, the race, the clicks: 4 minutes
node --import tsx --test test/postgres/booked-number-key.test.ts   # both spellings: seconds
node --import tsx --test test/postgres/booked-number-unread.test.ts # a type whose bookings cannot be read: 3 minutes
node --import tsx test/performance/booked-number-lines.ts          # what it costs; BOOKED=1000 for the large case
```

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BOOKED-NUMBER-1", "base": "287962af9fa556bcaec1d07b8437582ba2bd9755", "head": "2fe0d674c595ef6931b40f7e47c573857e491f29", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/booked-stock.ts", "apps/web/src/component-registry.ts", "apps/web/src/stock-numbers.ts", "apps/web/src/surface-composition.ts", "apps/web/src/take-quantities.ts", "db/migrations/0248_booked_unit_number.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "packages/postgres-provider/src/booked-number-refusal.ts", "packages/postgres-provider/src/booked-stock-read.ts", "packages/postgres-provider/src/booked-stock-refusal.ts", "packages/postgres-provider/src/inventory-provider-error-mappings.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/postgres-provider/src/stock-numbers-read.ts", "test/architecture/expected-red-live-target.test.ts", "test/evidence/BOOKED-NUMBER-1.expected-red.json", "test/evidence/BOOKED-STOCK-1.expected-red.json", "test/helpers/booked-number-world.ts", "test/performance/booked-number-lines.ts", "test/postgres/booked-number-key.test.ts", "test/postgres/booked-number-unread.test.ts", "test/postgres/booked-number.test.ts", "test/postgres/pool-of-one.test.ts", "test/unit/booked-stock.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/booked-stock-read.ts", "name": "bookedNumbersRead"}, {"path": "packages/postgres-provider/src/booked-number-refusal.ts", "name": "namingBookedNumber"}, {"path": "packages/postgres-provider/src/booked-stock-refusal.ts", "name": "bookedNumberSentence"}, {"path": "apps/web/src/stock-numbers.ts", "name": "bookingsNote"}, {"path": "apps/web/src/booked-stock.ts", "name": "unitNumberNote"}]}
```
