# BOOKED-STOCK-1 — stock a booking holds is shown as held and cannot be shipped to somebody else; exchanging a unit, designed and measured

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BOOKED-STOCK-1` from `packet/BATCH-253` 3fe4ec9f6, with `claude/older-controls-254` and `packet/THREE-IN-ONE-1` b0c495eb6 (its finished tip). Critical: stock, one migration, `0231_booked_unit_stock.sql` (provisional number). Test shard 208 (provisional). No table, permission, role, table grant or EXECUTE grant; no change kind, reader rung, dependency or AI exception.

## Start
- **Exists:** a booked unit's stock moves with Hand over and Return (UNIT-STOCK-1/2). The stock engine refuses a movement that eats into sales reservations. The booking engine can exchange a unit inside one booking (`swap`, 0059).
- **Missing (a), proved red first:** the stock engine did not know bookings. A sale took a booked unit; a sale also took a unit that was OUT, from the "out" place; a costed slip did the same.
- **Missing (b):** no form makes the exchange step, and a unit that is stock refuses it.
- **Built:** (a) whole. (b) is a design, `docs/design-notes/UNIT-EXCHANGE.md`; its first slice is a measurement on PostgreSQL, not product code.

## Claims
1. A sale, slip, adjustment or transfer that would leave less at a place than the units a booking holds there is refused whole, at commit, through every door: "This stock is booked, or is out with somebody on a booking, so it is not free to take. Nothing was moved. Return it or cancel its booking first, then try again."
2. Held means: out on a booking, at the place its stored hand-over took it to; or held, confirmed and not over, at its own place. Each unit counts once, however many bookings it has. A booking still to come counts. One whose hours have passed unused holds nothing. A booked unit without an item or a place holds no stock anywhere.
3. On hand and stock value never change because of a booking. A company that books nothing keeps every figure and every refusal: nothing is held, so the check ends before it reads stock or reservations.
4. A booking being made at the same moment is not overtaken, by a shipment or by a reservation: "try again".
5. "Held by bookings" (item's page, "Stock by location", "Stock by item"): item, place, on hand, booked, reserved for orders, free to take, units. **Free to take is what a slip can take**: on hand less booked less reserved, never below 0. A slip that takes more is refused in words, also when bookings and orders only together cover the stock.
6. A sales order cannot reserve, and an owner-built record cannot hold for its lines, what a booking holds or what would then not be free: the same words, under the same stock locks, at commit. A reservation made earlier stays, can be released, and still ships.
7. Hand over and Return stopped by a reservation name it: "its stock there is reserved for sales order SO-12". The name is read with the person's own rights; without them it says "an order you may not see".
8. An exchange of the booked unit inside one booking bills one run of time: seven days at 30.00 with a change at noon are 210.00. **The same change on two records bills 150.00 + 90.00 = 240.00**: no hour twice, but the day of the change on both.

## Review round 1 (REVISE 40220bb95): found, changed
- B1: one booked unit with an empty link made the whole table unreadable, with "not shown to you". Such units are left out of `booking_stock_held` and named under the table: "1 booked unit has no item or place and is not counted: Old saw." "Not shown to you" is now only for a refused read; any other failure has its own words.
- B2: "Free to take" left out reservations. Claim 5; a test compares page and slip for 5 on hand, 1 booked, 4 reserved, and for a unit reserved and booked at once.
- (3) Built: claims 6 and 7. The earlier record was wrong: a reservation blocked the **Hand over** too, not only the Return.
- (4) The released plan is read once for each transaction, the sign is looked at first, and the grant is found by its index. Slip of 100 lines, two runs each: with bookable units 3.4 and 3.1 s before, 0.67 and 0.71 s after; without 0.88 s before, 0.45 s after (each pair measured at the same time on the same machine).
- More than 96 units: the page reads totals from the database in one call. It shows up to 50 places (and says how many more), and names up to ten units for each place.

## Where
`booking_stock_held` is the one answer to "what is held". `booking_stock_left` adds on hand and reserved; `booking_stock_keep` refuses with it inside `stock_movement_complete` (0224 whole, plus one line). `reservation_stock_keep` refuses a reservation: a trigger on two tables of the platform where the command already names it (its change document, or the creation it recorded). `booking_availability` (0091 whole, plus one addition) gives the page its totals after its own permission checks. The page: `booked-stock-read.ts`, `apps/web/src/booked-stock.ts`; the order's name: `reserved-unit-refusal.ts`.

## Controls (`test/evidence/BOOKED-STOCK-1.expected-red.json`)
10/10 red and restored in the sandbox this round. B1: `bs1-empty-link-hides-table`. "Free to take": `bs1-reserved-shown-free` (page), `bs1-promised-stock-taken` (slip). Reserving: `bs1-order-reserves-booked`, `bs1-earlier-reservation-ships`. From before: `bs1-booked-unit-shipped`, `bs1-held-counted-twice`, `bs1-booking-overtaken`, `bs1-booked-shown-free`, `bs1-exchange-billed-twice`.
Older controls that name 0231 (`x22-movement-anchor`, `x22-movement-outcome`, `x22-transfer-fact-values`, `booking-eligibility-owner`): their text is unchanged; `validate` finds it; not run again this round.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- PostgreSQL, 0 failed: `booked-stock` 5, `booked-stock-orders` 8 (new), `unit-link-later` 1, `billing-exchange` 1, `owner-clicks-unit-stock` 1 (browser), `unit-stock-custody` 17, `-books` 7, `-costs` 10, `-publish` 1, `line-stock` 14, `-hold` 8, `-hold-window` 11, `-offer` 4, `fulfillment` 1, `inventory-posting` 19, `-stock-count` 15, `-documents` 10, `stock-books-receive` 23, `stock-accounting-rails` 18, `document-stock-issue` 13, `-return` 10, `-valued` 2, `booking-serving` 5, `-availability` 7, `-commitments` 41, `resource-allocation-part-1` 3, `billing-binding-possession` 16, `billing-many-possession` 1, `workflow-record-transitioned` 8, `trust-substrate` 3, `migrations` 10 (C.UTF-8 cluster); browser journeys `three-in-one-together`, `-rental`, `-fleet`, `-one-unit`, `-distribution`, `-goods-back`, `-repair` 1 each.
- `three-in-one-one-unit` recorded the gap "a booked unit is sold" and asks to be rewritten when it closes: the sale is now refused and the hand-over works.
- Unit: the 49 files that touch the changed code, 526/526. Architecture, whole suite: 397 of 404. One was mine (a test shard over its time budget), fixed and that file rerun; six need a real docker or a non-root user (as THREE-IN-ONE-1 records).
- `tsc` (5120 MB) 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK (5106 entries). `db/schema.snapshot.json` regenerated on C.UTF-8: only this packet's objects differ. The fresh-tenant replay snapshot, regenerated, is unchanged.

## Not verified
Full CI and hosted runners. Supplier return and receipt reversal of a booked unit (the same check, no test of their own). The refusal itself in a company with stock accounting (its suites pass). Two companies that share an item: scoped by company in every read, no control. A put-back that holds again for its record while stock is over-promised: let through on purpose, no test.

## Limits and follow-ups
- "Available" on the item's page and "Stock by item" still means on hand less reservations; the table beside it also subtracts bookings.
- A slip that uses up its own record's hold AND takes more of the same item at the same place is judged against the bookings alone, as before.
- A booking does not look at reservations, so a unit an order reserved can still be booked; its Hand over then names the order.
- A stock count is not refused. A unit whose record says another place than its stock is held where the record says.
- A bookable type with rules on which work may use a unit says "could not be worked out here"; the refusals still work.
- (b): exchange for a unit that is not stock; then for one that is; one button that makes a record for each unit; one invoice for them.

## For the owner (nothing was assumed)
1. A replacement at another price: keep the order's price (recommended, today's rule) or charge the new unit's from the exchange on.
2. Time between breakdown and replacement: charged, or paused.
3. Units that come and go separately: a started day is charged once for each unit's record today.

## Join notes
RATE-CARD-1 and BILLING-FOLLOWUPS-1 read the same single run of time, so an exchange inside one booking needs nothing from them. BOOKED-STAGES-1's limit on where a booking may be held must also cover the exchange. BOOKING-EDGES-1 changes `booking_apply`; this packet does not touch it. Batch 254 takes 0231 to 0236: renumber this one after them and re-point its SQL controls and the four older ones. BOOKING-EDGES-1's exclusion of outages from a live booking belongs in `booking_stock_booked` too. Any lane that replaces `stock_movement_complete` or `platform.booking_availability` must carry the added line. THREE-IN-ONE-1: its row N9 "a booked unit looks like free stock" is closed; its record was not edited, its `-one-unit` file was (part 2).

## Test it yourself
On the staff ERP, with "Bookings that move stock" set up and five of an item received: hold and confirm one Tool on a Visit, then open "Stock by location". It still says five on hand; "Held by bookings" says booked 1, free to take 4. Reserve four for a sales order: free to take 0. Reserving a fifth is refused. Hand it over: the table shows it at its out place, "(out)". Try to ship five, or the one that is out: refused in the words above. Return it: the table is gone.
```
export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH
node --import tsx --test test/postgres/booked-stock.test.ts          # the refusals and the figures, 2 minutes
node --import tsx --test test/postgres/booked-stock-orders.test.ts   # orders and bookings together, 2 minutes
node --import tsx --test test/postgres/billing-exchange.test.ts      # what an exchange bills, 1 minute
```

## Decisions
- The check is in the database, not the TypeScript kernel: the kernel may not read bookings, and a new function for it would have needed a new EXECUTE grant.
- A reservation is refused by a trigger, not by a new function the runtime may call: that would have needed a new EXECUTE grant. A trigger only refuses; it gives nobody a new read. The plan's few names are kept in a setting that ends with the transaction, as `north_star.ledger_entry_written` is.
- Owner-built records' holds are refused like sales orders': the page counts both as reserved.
- It never waits for a booking in progress; it says "try again". Waiting while holding the item's row could make the two stop each other.
- Files of other topics, small edits: `surface-runtime.ts`, `component-registry.ts`, the two composition roots, `owner-clicks-unit-stock.test.ts` (assertions added), `billing-drafts-fixture.ts` and `-world.ts` (an exchange step made by hand), `module-runtime-interpreter.ts` (a refusal made at commit is put into words), `booking-capability-executor.ts`, `fulfillment-capability-executor.ts`.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BOOKED-STOCK-1", "base": "b0c495eb69e9a28890bbaa975ebd734d4a143c7a", "head": "22fd157ebceba9a31deda61b3e303c23efd553af", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/src/booked-stock.ts", "apps/web/src/component-registry.ts", "apps/web/src/plain-refusals.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0231_booked_unit_stock.sql", "db/schema.snapshot.json", "docs/design-notes/UNIT-EXCHANGE.md", "package.json", "packages/canonical-model/src/booked-stock.ts", "packages/postgres-provider/src/booked-stock-read.ts", "packages/postgres-provider/src/booked-stock-refusal.ts", "packages/postgres-provider/src/booking-capability-executor.ts", "packages/postgres-provider/src/fulfillment-capability-executor.ts", "packages/postgres-provider/src/inventory-posting-error.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/inventory-provider-error-mappings.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/reserved-unit-refusal.ts", "test/agent/arrange.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BOOKED-STOCK-1.expected-red.json", "test/evidence/X18-RESOURCE-ELIGIBILITY.expected-red.json", "test/evidence/X22-S1B-RAILS.expected-red.json", "test/helpers/billing-drafts-fixture.ts", "test/helpers/billing-drafts-world.ts", "test/helpers/reachability-producers.ts", "test/postgres/billing-exchange.test.ts", "test/postgres/booked-stock-orders.test.ts", "test/postgres/booked-stock.test.ts", "test/postgres/owner-clicks-unit-stock.test.ts", "test/postgres/three-in-one-one-unit.test.ts", "test/postgres/unit-link-later.test.ts", "test/unit/booked-stock.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/booked-stock-read.ts", "name": "bookedStockRead"}, {"path": "apps/web/src/component-registry.ts", "name": "renderBookedStock"}, {"path": "packages/canonical-model/src/booked-stock.ts", "name": "freeToTake"}, {"path": "packages/postgres-provider/src/reserved-unit-refusal.ts", "name": "reservedUnitRefusal"}]}
```
