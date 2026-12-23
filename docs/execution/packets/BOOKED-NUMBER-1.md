# BOOKED-NUMBER-1 — a booked unit keeps its own lot or serial number out of sales, not only one of its kind

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BOOKED-NUMBER-1` from `packet/BATCH-257` 8226b1899, merged up to its final 0d0a931ef. Critical: every stock movement and reservation passes the changed check. **Migration 0248** (provisional; it was 0246 until BATCH-257 took 0246 and 0247). No table, permission, role, table grant or EXECUTE grant; no reader rung, change kind, dependency or AI exception.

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

## Decisions
- A booking moved to OTHER DAYS still keeps D-2, and the words give the new day: 0242 already keeps a unit for a booking still to come, and a sale is for good. Cancelling, booking another unit instead, or giving the unit another number frees it.
- The engine's `swap` stays refused for a unit that is stock (0221). "Swapped" is proved as cancel and book another.
- A booking made after D-2 was sold is not refused (a unit whose number was never received can be booked today); its hand-over is, and it can be cancelled.
- The naming read runs after the refusal, in `ReleaseRoutingOperationGateway`; if it fails, the plain refusal stands.

## Controls
`BOOKED-NUMBER-1.expected-red.json`: `bn1-booked-number-leaves`, `bn1-booked-number-reserved`, `bn1-present-name-of-a-unit-out`, `bn1-lot-kept-beside-orders`, `bn1-key-keeps-case`, `bn1-booked-number-offered`, `bn1-work-told-without-right`. Re-pointed to 0248, same mutation: `bs1-promised-stock-taken`, `bs1-earlier-reservation-ships`, `bs1-reserved-unit-shipped`, `bs1-order-reserves-booked`. All eleven run here: red for the declared reason, restored, green again.

## Gates
- **PostgreSQL**, 0 failed: `booked-number` 16 (new, with the Chromium journey; run again after the last merge), `booked-number-key` 1 (new), `booked-stock` 5, `booked-stock-orders` 12, `unit-link-later` 1, `stock-tracking-units` 3, `-many` 3, `-take` 3, `-trade` 14, `-clicks` 7, `-documents` 8, `unit-stock-custody` 17, `-books` 7, `-costs` 10, `-publish` 1, `put-back-numbered` 1, `pool-of-one` 3, `generate-pool` 8, `approve-together` 1, `line-stock-hold` 8, `booking-availability` 7, `booking-serving` 5 (3 skipped by their own condition), `fulfillment` 1, `inventory-posting` 19; on a C.UTF-8 cluster `migrations` 10, `trust-substrate` 3 (both are red on en_US.UTF-8 by the order of the snapshot).
- **At once:** six rounds of booking D-2 against posting it away; both orders are met every run, exactly one gets D-2, the loser reads why, nothing hangs.
- **Cost.** 600 serials at one place, 100 booked, 50 of them out: a slip of 10 lines posts in 220 ms against 192 ms under 0242, so 2.8 ms more a movement (limit 20). The page's list of numbers: 155 ms.
- `tsc` (5120 MB) 0; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK (5480 entries). Schema snapshot regenerated on C.UTF-8: only this packet's functions differ. The replay snapshot, regenerated before the merge, was unchanged.
- **Unit and integration files that touch the changed code** (49): 688 of 690. `record-import-task` was red only because the tree held an uncommitted record, and is green since. `canonical-model/surface-composition` ("the composed pages declare alerts...") expects a list without `receive_lines_numbers`: this packet does not touch the test or its subject; LOT-SERIAL-2 added that input. **The base needs that one line.**
- **Architecture:** 403 of 409; the six need a real docker or a user who is not root.

## Not verified
Full CI and hosted runners. The staff ERP with separate database logins (the clicked journey runs on the local demo company). Counter sale and receipt reversal of a booked number (the same check, no test of their own).

## Limits and follow-ups
- **Two spellings.** The number's canonical form exists in TypeScript and in SQL. Compared here over all 297,333 assigned characters: 93 differ, all letters or digits that Unicode added in 2024 or later, which PostgreSQL 16 does not fold yet. Such a unit keeps a count, not its number. The committed test compares hard cases and settled blocks.
- Two units of one item with the same serial both keep that number; only one can be handed over.
- A sales shipment that uses its reservation of one lot and takes more of another at the same place is judged against bookings alone, as 0242 does.
- "Available" on the item's page still does not subtract bookings (0242's follow-up).

## Test it yourself
In a company with "Track lots and serial numbers" on and "Bookings that move stock" set up: receive serials D-1 and D-2 of one item. Make a Tool called D-2 with that item, and book it on a Visit. Open a sales order for one and press Ship: only D-1 is listed. Type D-2: you read for whom and since when it is booked. Ship D-1. Hand D-2 over and take it back: both work.
```
export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH
node --import tsx --test test/postgres/booked-number.test.ts       # every way out, the race, the clicks: 4 minutes
node --import tsx --test test/postgres/booked-number-key.test.ts   # both spellings: seconds
node --import tsx test/performance/booked-number-lines.ts          # what it costs
```

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BOOKED-NUMBER-1", "base": "0d0a931eff3dfd35e29c79985f401689b6c52e81", "head": "cee74f32cfa65df7788f67170fca4b4a71e68918", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/stock-numbers.ts", "apps/web/src/surface-composition.ts", "db/migrations/0248_booked_unit_number.sql", "db/schema.snapshot.json", "packages/postgres-provider/src/booked-number-refusal.ts", "packages/postgres-provider/src/booked-stock-read.ts", "packages/postgres-provider/src/booked-stock-refusal.ts", "packages/postgres-provider/src/inventory-provider-error-mappings.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/postgres-provider/src/stock-numbers-read.ts", "test/architecture/expected-red-live-target.test.ts", "test/evidence/BOOKED-NUMBER-1.expected-red.json", "test/evidence/BOOKED-STOCK-1.expected-red.json", "test/helpers/booked-number-world.ts", "test/performance/booked-number-lines.ts", "test/postgres/booked-number-key.test.ts", "test/postgres/booked-number.test.ts", "test/unit/booked-stock.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/booked-stock-read.ts", "name": "bookedNumbersRead"}, {"path": "packages/postgres-provider/src/booked-number-refusal.ts", "name": "namingBookedNumber"}, {"path": "packages/postgres-provider/src/booked-stock-refusal.ts", "name": "bookedNumberSentence"}]}
```
