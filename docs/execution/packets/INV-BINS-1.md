# INV-BINS-1 — bins inside a warehouse: stock by warehouse and bin, a default bin, put away to it

Status: STOP — fix (a)-(c) of the 2026-12-11 ruling needs a Task cleanup-on-refusal runtime feature that does not exist; orchestrator ruling owed
CI tier: pending full
INV-VALUATION P8 (B7) as amended (design read amendments 1-5 "All", 25 "P8"; orchestrator ruling 2026-12-11, wave 1).
Base `origin/packet/TRAIN-3` `5ea65f0fd`. No migration (top stays `0140`), no reader rung, no floor rises. Module: Catalog
(one child record type) and Inventory (one query); merges after P3 if both mount Inventory (read amendment 5 / §3).
Critical paths touched: none. Kernel untouched: put-away posts through the existing transfer Post. Stops: finding 5.

## Claims

1. Warehouse-of (`P/warehouse-of.ts` `warehouseOf`, P12 reuses it): the nearest location of the warehouse type on the
   chain of containing locations, itself first; no warehouse on the chain → the outermost location; unknown → null; a
   loop in what it is given is refused; a warehouse in a yard is its bins' warehouse. No stock dimension (ADR-0069).
2. Stock by warehouse and bin: query `posted_stock_bin_list`, a read-model copy of `posted_stock_balance_list` (same
   selections, scope, paging; that List untouched). Per row: warehouse, bin (null when the location is the warehouse),
   In warehouse = exact sum (10^-18 integers) of the item's posted balances of that unit in the page's company whose
   location is in that warehouse, default bin, put-away bin. Withheld reads state null. Locations are read by id
   (`location_get`, archived included) for the item's balances, default bins and their chains only; an unplaceable
   balance makes In warehouse null, never smaller; `stock` must take the company; every page read, no 5,000 cap.
3. A warehouse without bins reads exactly as today: its own warehouse, no bin, In warehouse = its posted quantity; the
   Stock by location dataset, posted stock List and every pre-existing release member are unchanged (authored diff vs
   base: additions only plus two datasets and three actions appended to `item_detail`; lineage planner admitted it).
4. Default bin: child record `item_default_bin` of the item (warehouse id, bin id), set and removed on the item page.
   Used only when the bin is inside that warehouse, is not archived and is the warehouse's only live default bin.
5. Put away (item page Task, selected stock row): creates a transfer document from the row's location to the default
   bin, names it as its own source, adds one line and posts it through `inventory_transaction_post` (existing,
   `humanRequired` there; this packet hard-codes no confirmation, amendment 3). Offered only where a default bin
   applies and the stock is not already in it. Kernel refusals (e.g. more than on hand) move nothing.

## Decisions

- One default bin per warehouse is a read rule (two live → none), not a scoped unique key: `unique: parent` raises
  every release's surface reader floor to 70 and broke base floors (seen; reverted).
- Header actor is the literal `put-away` (`viewer` raises the surface floor to 106); movements carry the real actor
  (tested; no control: the kernel's read-back refuses any other actor first).
- STOP (finding 5, ruling (a)-(c)): a refused put-away leaves its draft. No transfer cancel exists (only
  `inventory_transaction_archive`, which hides a draft that still reads `draft`), and the Task runner runs no step after
  a refused one: cleanup needs a new step key (schema, compiler, runner, lineage) = the filed atomic Task. Ruling owed.
- Archiving a location holding stock already refuses: its movements name it (`restrict`; tested). No control: release
  verification's own probe reds first. Filed: an archive racing a first posting into it (posting reads it unlocked).
- `warehouse-of` and the read model live in the provider (PRESS013); the binding routes via the count read model.
- Stock by bin is shown on the item page (company-scoped); a standalone List by warehouse/bin/lot is P12's.
- Catalog/Inventory family contracts gain `item_default_bin` (tenantShared; `→ item` crossEntityAllowed), as item_alias.
- Re-recorded app-derived digests: booking-slot v1/v2 chain fixtures, X9 composed-fixture release root.

## Controls (`test/evidence/INV-BINS-1.expected-red.json`, all 12 RUN red, restored, at `1af36a09`)

- `inv-bins-warehouse-of-nearest` → claim 1 (unit); `inv-bins-yard-warehouse` → claim 1 (PostgreSQL, finding 6).
- `inv-bins-warehouse-total`, `inv-bins-company-scope` (finding 2) → claim 2 (PostgreSQL).
- `inv-bins-archived-bin-counted`, `inv-bins-unplaced-unknown` (finding 1), `inv-bins-withheld-null` (finding 3),
  `inv-bins-unscoped-stock-refused` (finding 2), `inv-bins-no-row-cap` (finding 4) → claim 2 (unit).
- `inv-bins-default-inside`, `-default-ambiguous` → claim 4; `-put-away-in-place` → claim 5. No SQL is mutated.

## Gates (local, sandbox recipe)

- typecheck, eslint (changed files), prettier: green. `check:app-release` green; lineage rebuilt from base (4 → 5).
- Fix round `test:unit` 1446/1467; the 21 failures are the same as at the previous head `4226d88b` (same files run
  there), recorded identical to base; none new. `inv-bins` unit 9/9. Typecheck, eslint, prettier green.
- PostgreSQL `inv-bins.test.ts` (postgres-64, estimate 90 s) green, ~50 s local; no other file reads this model.
- Schema: no migration, `db/schema.snapshot.json` unchanged; fresh-tenant replay snapshot regenerated: no change.
- `regen-shared --check` current. rental-customize-discovery 52/52, longest step 41.4 s, limit 90 s unchanged.

## Test it yourself (under ten minutes)

`corepack pnpm dev`, sign in, open Locations:
1. Create **CAL-A1** (type Storage) inside **CAL-WH**. Move 3 notebooks CAL-WH → CAL-A1 with a Transfer.
2. Open the item **Field notebook**: *Stock by warehouse and bin* shows CAL-WH with no bin (7) and CAL-WH / CAL-A1 (3),
   both In warehouse **10**. *Stock by location* is as before.
3. **Add default bin**: Warehouse CAL-WH, Bin CAL-A1. Select the CAL-WH row, **Put away** 2: CAL-WH 5, CAL-A1 5, a
   posted transfer "Put away to its default bin" in Transfers. The CAL-A1 row offers no Put away.

## Filed

- P12: Lists by warehouse/bin/lot reuse `warehouseOf`; a write-time one-per-warehouse key waits for a floor-neutral
  scoped unique (or a precondition that can read siblings).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INV-BINS-1","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"9624e24df08cb275524c32dbecdf60172e19788c","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/release/current-policy-bindings.json","docs/execution/audits/AI-COVERAGE.md","package.json","packages/compiler/src/conformance.ts","packages/domain/src/app/builder.ts","packages/domain/src/app/record-references.ts","packages/domain/src/catalog/definition.ts","packages/domain/src/inventory/bins.ts","packages/domain/src/inventory/contracts.ts","packages/domain/src/inventory/item-stock-workspace.ts","packages/domain/src/inventory/workspace.ts","packages/postgres-provider/src/inventory-count-read-model.ts","packages/postgres-provider/src/stock-bin-read-model.ts","packages/postgres-provider/src/warehouse-of.ts","test/architecture/repository-hygiene.test.ts","test/evidence/INV-BINS-1.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/helpers/reachability-producers.ts","test/postgres/fresh-tenant-full-replay-schema.snapshot.json","test/postgres/inv-bins.test.ts","test/unit/inv-bins.test.ts","test/unit/inventory-definition.test.ts","test/unit/workspace-contract.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/warehouse-of.ts","name":"warehouseOf"},{"path":"packages/postgres-provider/src/warehouse-of.ts","name":"containmentIndex"},{"path":"packages/postgres-provider/src/stock-bin-read-model.ts","name":"stockBinReadModel"},{"path":"packages/postgres-provider/src/inventory-count-read-model.ts","name":"inventoryCountReadModel"},{"path":"packages/domain/src/inventory/bins.ts","name":"stockBinQueries"},{"path":"packages/domain/src/inventory/item-stock-workspace.ts","name":"itemStockWorkspace"}]}
```
