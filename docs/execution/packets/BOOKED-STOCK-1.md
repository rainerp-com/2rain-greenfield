# BOOKED-STOCK-1 — stock a booking holds is shown as held and cannot be shipped to somebody else; exchanging a unit, designed and measured

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BOOKED-STOCK-1` from `packet/BATCH-253` 3fe4ec9f6, with `claude/older-controls-254` and `packet/THREE-IN-ONE-1` daac0dec8. Critical: stock, one migration, `0231_booked_unit_stock.sql` (provisional number). Test shard 208 (provisional). No table, permission, role, table grant or EXECUTE grant; no change kind, reader rung, dependency or AI exception.

## Start
- **Exists:** a booked unit's stock moves with Hand over and Return (UNIT-STOCK-1/2). The stock engine refuses a movement that eats into sales reservations. The booking engine can exchange a unit inside one booking (`swap`, 0059).
- **Missing (a), proved red first:** the stock engine did not know bookings. A sale took a booked unit; a sale also took a unit that was OUT, from the "out" place; a costed slip did the same.
- **Missing (b):** no form makes the exchange step, and a unit that is stock refuses it.
- **Built:** (a) whole. (b) is a design, `docs/design-notes/UNIT-EXCHANGE.md`; its first slice is a measurement on PostgreSQL, not product code.

## Claims
1. A sale, slip, adjustment or transfer that would leave less at a place than the units a booking holds there is refused whole, at commit, through every door: "This stock is booked, or is out with somebody on a booking, so it is not free to take. Nothing was moved. Return it or cancel its booking first, then try again."
2. Held means: out on a booking, at the place its stored hand-over took it to; or held, confirmed and not over, at its own place. Each unit counts once, however many bookings it has. A booking still to come counts, because a shipment is for good. A booking whose hours have passed unused holds nothing.
3. On hand and stock value never change because of a booking. An item nobody books behaves as before.
4. A booking being made at the same moment is not overtaken: the shipment says "try again". This holds for the first booking a company ever makes (found by the control, then fixed).
5. The item's page, "Stock by location" and "Stock by item" show "Held by bookings": item, place, on hand, booked, free to take, and which units, with "(out)". A person who may not read the units is told so and sees no figure. Seen by an owner in a browser.
6. An exchange of the booked unit inside one booking bills one run of time: seven days at 30.00 with a change at noon are 210.00. **The same change on two records bills 150.00 + 90.00 = 240.00**: no hour twice, but the day of the change on both.

## Where
`booking_stock_held` is the one answer to "what is held"; `booking_stock_keep` refuses with it, inside `stock_movement_complete` (0224 whole, plus one line), which every stock movement already passes. `booking_availability` (0091 whole, plus one addition) tells the page, after its own permission checks; its answer for other record types is unchanged. The page: `booked-stock-read.ts`, `apps/web/src/booked-stock.ts`.

## Controls (`test/evidence/BOOKED-STOCK-1.expected-red.json`)
`bs1-booked-unit-shipped`, `bs1-held-counted-twice`, `bs1-booking-overtaken`, `bs1-booked-shown-free`, `bs1-exchange-billed-twice`: 5/5 red and restored in the sandbox on the final code. The first three change the migration, the fourth the page's read, the fifth the billing engine.
Older controls re-pointed to 0231 because their text moved, same mutation, 4/4 red and restored: `x22-movement-anchor`, `x22-movement-outcome`, `x22-transfer-fact-values`, `booking-eligibility-owner`.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- PostgreSQL, 0 failed on the final code: `booked-stock` 5/5 (new), `billing-exchange` 1/1 (new), `owner-clicks-unit-stock` 1/1 (browser, with the held table on the list and the item's page), `unit-stock-custody` 17, `-books` 7, `-costs` 10, `-publish` 1, `stock-books-receive` 23, `stock-accounting-rails` 18, `document-stock-issue` 13, `-return` 10, `line-stock-hold` 8, `-hold-window` 11, `inventory-posting` 19, `inventory-stock-count` 15, `fulfillment` 1, `three-in-one-fleet` 1, `billing-binding-possession` 16, `billing-many-possession` 1, `booking-serving` 5, `booking-availability` 7, `booking-commitments` 41, `resource-allocation-part-1` 3, `migrations` 10 (C.UTF-8 cluster). On the first slice only: `three-in-one-rental` 1.
- `three-in-one-together` FAILS here two times out of two, on a line this packet did not change: it expects two places of one item in a fixed order, and "Stock by location" sorts by SKU only. The THREE-IN-ONE lane fixed it on its branch (2d9771a8b). With that comparison made order-free in a scratch copy it passes 1/1 with this code.
- Unit: the 59 files that touch the changed code, 838/838. Architecture, whole suite: 395 of 404; three were mine, fixed and those files rerun; six need a real docker or a non-root user (as THREE-IN-ONE-1 records).
- `tsc` (5120 MB) 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK (5091 entries). `db/schema.snapshot.json` regenerated on C.UTF-8: only this packet's objects differ. The fresh-tenant replay snapshot, regenerated, is unchanged.

## Not verified
Full CI and hosted runners. A stock transfer and an adjustment of a booked unit (same check, no test of their own). A company with stock accounting: its suites pass, but the refusal itself was tested in a company without.

## Limits and follow-ups
- "Available" on the item's page and "Stock by item" still means on hand less reservations; the table beside it is what subtracts bookings. Changing that column changes the compiled application, for every company.
- A sales order can still RESERVE a booked unit; its shipment is refused. While a reservation stands at the "out" place, the unit's Return is refused until it is released (as before this packet).
- A stock count is not refused: it records what is there.
- A unit whose record says another place than its stock is held at the place the record says.
- A bookable type with rules on which work may use a unit ("eligibility") shows "not shown to you" here; the refusal still works.
- More than 96 bookable units: the two lists say so instead of adding up a part; one item's page still shows its own.
- Cost: about 15 ms for each stock movement line (the released plan is read once more), about three times that where units exist.
- (b): exchange for a unit that is not stock; then for one that is (four movements in one transaction, pairing keyed by booking AND revision); one button that makes a record for each unit; one invoice for them.

## For the owner (nothing was assumed)
1. A replacement at another price: keep the order's price (recommended, today's rule) or charge the new unit's from the exchange on.
2. Time between breakdown and replacement: charged, or paused.
3. Units that come and go separately: a started day is charged once for each unit's record today.

## Join notes
RATE-CARD-1 and BILLING-FOLLOWUPS-1 read the same single run of time, so an exchange inside one booking needs nothing from them. BOOKED-STAGES-1's limit on where a booking may be held must also cover the exchange. BOOKING-EDGES-1 changes `booking_apply`; this packet does not touch it. Any lane that replaces `stock_movement_complete` or `platform.booking_availability` must carry the added line. THREE-IN-ONE-1: its row "a booked unit looks like free stock" can be closed after the join; its files were not edited.

## Test it yourself
On the staff ERP, with "Bookings that move stock" set up and five of an item received: hold and confirm one Tool on a Visit, then open "Stock by location". It still says five on hand; "Held by bookings" says booked 1, free to take 4. Hand it over: the table shows it at its out place, "(out)". Try to ship five, or the one that is out: refused in the words above. Return it: the table is gone.
```
export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH
node --import tsx --test test/postgres/booked-stock.test.ts       # the refusals and the figures, 2 minutes
node --import tsx --test test/postgres/billing-exchange.test.ts   # what an exchange bills, 1 minute
```

## Decisions
- The check is in the database, not the TypeScript kernel: the kernel may not read bookings, and a new function for it would have needed a new EXECUTE grant.
- It never waits for a booking in progress; it says "try again". Waiting while holding the item's row could make the two stop each other.
- Files of other topics, small edits: `surface-runtime.ts`, `component-registry.ts`, the two composition roots, `owner-clicks-unit-stock.test.ts` (assertions added), `billing-drafts-fixture.ts` and `-world.ts` (an exchange step made by hand).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BOOKED-STOCK-1", "base": "daac0dec852d240092fc3759bacb999340809228", "head": "e07314ff64c1e141b05f8db084421dbb109fdcc5", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/src/booked-stock.ts", "apps/web/src/component-registry.ts", "apps/web/src/plain-refusals.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0231_booked_unit_stock.sql", "db/schema.snapshot.json", "docs/design-notes/UNIT-EXCHANGE.md", "package.json", "packages/canonical-model/src/booked-stock.ts", "packages/postgres-provider/src/booked-stock-read.ts", "packages/postgres-provider/src/inventory-posting-error.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BOOKED-STOCK-1.expected-red.json", "test/evidence/X18-RESOURCE-ELIGIBILITY.expected-red.json", "test/evidence/X22-S1B-RAILS.expected-red.json", "test/helpers/billing-drafts-fixture.ts", "test/helpers/billing-drafts-world.ts", "test/helpers/reachability-producers.ts", "test/postgres/billing-exchange.test.ts", "test/postgres/booked-stock.test.ts", "test/postgres/owner-clicks-unit-stock.test.ts", "test/unit/booked-stock.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/booked-stock-read.ts", "name": "bookedStockRead"}, {"path": "apps/web/src/component-registry.ts", "name": "renderBookedStock"}, {"path": "packages/canonical-model/src/booked-stock.ts", "name": "heldAtPlaces"}]}
```
