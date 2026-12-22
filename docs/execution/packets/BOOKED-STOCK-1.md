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
- (4) The released plan is read once for each transaction, the sign is looked at first, and the grant is found by its index. Slip of 100 lines, two runs each: with bookable units @@UNITS@@; without @@BASE@@.
- More than 96 units: the page reads totals from the database in one call. It shows up to 50 places (and says how many more), and names up to ten units for each place.
- A comment in `component-registry.ts` was above the wrong function.

## Where
`booking_stock_held` is the one answer to "what is held". `booking_stock_left` adds on hand and reserved; `booking_stock_keep` refuses with it inside `stock_movement_complete` (0224 whole, plus one line). `reservation_stock_keep` refuses a reservation: a trigger on two tables of the platform where the command already names it (its change document, or the creation it recorded). `booking_availability` (0091 whole, plus one addition) gives the page its totals after its own permission checks. The page: `booked-stock-read.ts`, `apps/web/src/booked-stock.ts`; the order's name: `reserved-unit-refusal.ts`.

## Controls (`test/evidence/BOOKED-STOCK-1.expected-red.json`)
@@CONTROLS@@
Older controls that name 0231 (`x22-movement-anchor`, `x22-movement-outcome`, `x22-transfer-fact-values`, `booking-eligibility-owner`): their text is unchanged; `validate` finds it; not run again this round.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
@@GATES@@

## Not verified
Full CI and hosted runners. The refusal itself in a company with stock accounting (its suites pass). Two companies that share an item: scoped by company in every read, no control. A put-back that holds again for its record while stock is over-promised: let through on purpose, no test.

## Limits and follow-ups
- "Available" on the item's page and "Stock by item" still means on hand less reservations; the table beside it also subtracts bookings.
- A slip that uses up its own record's hold AND takes more of the same item at the same place is judged against the bookings alone, as before.
- A booking does not look at reservations, so a unit an order reserved can still be booked; its Hand over then names the order.
- A stock count is not refused. A unit whose record says another place than its stock is held where the record says.
- A bookable type with rules on which work may use a unit says "could not be worked out here"; the refusals still work.
- Supplier return and receipt reversal of a booked unit: the same check, no test of their own.
- (b): exchange for a unit that is not stock; then for one that is; one button that makes a record for each unit; one invoice for them.

## For the owner (nothing was assumed)
1. A replacement at another price: keep the order's price (recommended, today's rule) or charge the new unit's from the exchange on.
2. Time between breakdown and replacement: charged, or paused.
3. Units that come and go separately: a started day is charged once for each unit's record today.

## Join notes
RATE-CARD-1 and BILLING-FOLLOWUPS-1 read the same single run of time, so an exchange inside one booking needs nothing from them. BOOKED-STAGES-1's limit on where a booking may be held must also cover the exchange. BOOKING-EDGES-1 changes `booking_apply`; this packet does not touch it. Batch 254 takes 0231 to 0236: renumber this one after them and re-point its SQL controls and the four older ones. BOOKING-EDGES-1's exclusion of outages from a live booking belongs in `booking_stock_booked` too. Any lane that replaces `stock_movement_complete` or `platform.booking_availability` must carry the added line. THREE-IN-ONE-1: its row "a booked unit looks like free stock" can be closed after the join; its files were not edited.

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
- A reservation is refused by a trigger, not by a new function the runtime may call: that would have needed a new EXECUTE grant. A trigger only refuses; it gives nobody a new read.
- The plan's few names are kept in a setting that ends with the transaction, as `north_star.ledger_entry_written` is.
- Owner-built records' holds are refused like sales orders': the page counts both as reserved.
- It never waits for a booking in progress; it says "try again". Waiting while holding the item's row could make the two stop each other.
- Files of other topics, small edits: `surface-runtime.ts`, `component-registry.ts`, the two composition roots, `owner-clicks-unit-stock.test.ts` (assertions added), `billing-drafts-fixture.ts` and `-world.ts` (an exchange step made by hand).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BOOKED-STOCK-1", "base": "daac0dec852d240092fc3759bacb999340809228", "head": "e07314ff64c1e141b05f8db084421dbb109fdcc5", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/src/booked-stock.ts", "apps/web/src/component-registry.ts", "apps/web/src/plain-refusals.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0231_booked_unit_stock.sql", "db/schema.snapshot.json", "docs/design-notes/UNIT-EXCHANGE.md", "package.json", "packages/canonical-model/src/booked-stock.ts", "packages/postgres-provider/src/booked-stock-read.ts", "packages/postgres-provider/src/inventory-posting-error.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BOOKED-STOCK-1.expected-red.json", "test/evidence/X18-RESOURCE-ELIGIBILITY.expected-red.json", "test/evidence/X22-S1B-RAILS.expected-red.json", "test/helpers/billing-drafts-fixture.ts", "test/helpers/billing-drafts-world.ts", "test/helpers/reachability-producers.ts", "test/postgres/billing-exchange.test.ts", "test/postgres/booked-stock.test.ts", "test/postgres/owner-clicks-unit-stock.test.ts", "test/unit/booked-stock.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/booked-stock-read.ts", "name": "bookedStockRead"}, {"path": "apps/web/src/component-registry.ts", "name": "renderBookedStock"}, {"path": "packages/canonical-model/src/booked-stock.ts", "name": "heldAtPlaces"}]}
```
