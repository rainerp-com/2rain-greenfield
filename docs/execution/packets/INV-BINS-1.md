# INV-BINS-1 — bins inside a warehouse: stock by warehouse and bin, a default bin, put away to it

Status: BUILT (review owed; full CI rides a train)
CI tier: full (pending)
INV-VALUATION P8 (B7) as amended (design read amendments 1-5 "All", 25 "P8"; orchestrator ruling 2026-12-11, wave 1).
Base `origin/packet/TRAIN-3` `5ea65f0fd`. No migration (top stays `0140`), no reader rung, no floor rises. Module: Catalog
(one child record type) and Inventory (one query); merges after P3 if both mount Inventory (read amendment 5 / §3).
Critical paths touched: none. Kernel untouched: put-away posts through the existing transfer Post. Stops: none.

## Claims

1. Warehouse-of (`P/warehouse-of.ts` `warehouseOf`, P12 reuses it): the nearest location of the warehouse type on the
   chain of containing locations, itself first; no warehouse on the chain → the outermost location; unknown → null; a
   loop in what it is given is refused. No new stock dimension (ADR-0069, amendment 25): balances stay per location.
2. Stock by warehouse and bin: query `posted_stock_bin_list`, a read-model copy of `posted_stock_balance_list` (same
   selections, scope, paging; that List untouched). Per row: warehouse, bin (null when the location is the warehouse),
   In warehouse = exact sum (10^-18 integers) of the item's posted balances of that unit in the page's company whose
   location is in that warehouse, default bin, put-away bin. Withheld reads state null, never a guess.
3. A warehouse without bins reads exactly as today: its own warehouse, no bin, In warehouse = its posted quantity; the
   Stock by location dataset, posted stock List and every pre-existing release member are unchanged (authored diff vs
   base: additions only plus two datasets and three actions appended to `item_detail`; lineage planner admitted it).
4. Default bin: child record `item_default_bin` of the item (warehouse id, bin id), set and removed on the item page.
   Used only when the bin is inside that warehouse and it is the warehouse's only live default bin for the item.
5. Put away (item page Task, selected stock row): creates a transfer document from the row's location to the default
   bin, names it as its own source, adds one line and posts it through `inventory_transaction_post` (existing,
   `humanRequired` there; this packet hard-codes no confirmation, amendment 3). Offered only where a default bin
   applies and the stock is not already in it. Kernel refusals (e.g. more than on hand) move nothing.

## Decisions

- One default bin per warehouse is a read rule (two live → none), not a scoped unique key: `unique: parent` raises
  every release's surface reader floor to 70 and broke base floors (seen; reverted).
- Header actor is the literal `put-away`: the `viewer` value raises the surface floor to 106; movements carry the real actor.
- A refused put-away leaves its transfer as a draft (as any refused transfer Post does); tested, visible in Transfers.
- `warehouse-of` and the read model live in the provider (press law PRESS013: no new domain imports in generic code);
  the binding joins `INVENTORY_READ_MODEL_BINDINGS` and routes through the count read model of the posting capability.
- Stock by bin is shown on the item page (company-scoped); a standalone List by warehouse/bin/lot is P12's.
- Catalog/Inventory family contracts gain `item_default_bin` (tenantShared; `→ item` crossEntityAllowed), as item_alias.
- Re-recorded app-derived digests: booking-slot v1/v2 chain fixtures, X9 composed-fixture release root.

## Controls (`test/evidence/INV-BINS-1.expected-red.json`, all 5 reproduced and restored locally)

- `inv-bins-warehouse-of-nearest` → claim 1 (unit). `inv-bins-warehouse-total` → claim 2 (PostgreSQL).
- `inv-bins-default-inside`, `inv-bins-default-ambiguous` → claim 4. `inv-bins-put-away-in-place` → claim 5.
- No SQL is mutated (no bound `$n` at stake); every kill is bound to its assertion's own message.

## Gates (local, sandbox recipe)

- typecheck, eslint (changed files), prettier: green. `check:app-release` green; lineage rebuilt from base (4 → 5).
- `test:unit` 1442/1463: the 21 failures are identical to base `5ea65f0fd` in this sandbox (shallow git, frozen-tree
  and environment tests); none new. `inv-bins` unit 5/5.
- PostgreSQL `test/postgres/inv-bins.test.ts` (shard postgres-64, estimate 90 s; ~51 s local) green; unchanged
  regression files locations, item-stock, catalog-extras, inventory-stock-counts 15/15 green. Architecture: press law, hygiene, reachability, expected-red live target, tenant completeness green;
  three failures identical to base (matrix lock, navigation budget, ADR-0011 enumeration).
- Schema: `db/schema.snapshot.json` unchanged (no migration; the sandbox regen only reorders overloads, not committed);
  fresh-tenant replay snapshot regenerated: additions only (the `item_default_bin` table).
- `regen-shared --check` current. rental-customize-discovery: longest step 58.4 s here vs 73.9 s on base, limit 90 s.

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
{"schemaVersion":"northstar.record-claim/v1","packet":"INV-BINS-1","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"5b456f17e4ed50114184771d65f35e20ea399e72","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/release/current-policy-bindings.json","docs/execution/audits/AI-COVERAGE.md","package.json","packages/compiler/src/conformance.ts","packages/domain/src/app/builder.ts","packages/domain/src/app/record-references.ts","packages/domain/src/catalog/definition.ts","packages/domain/src/inventory/bins.ts","packages/domain/src/inventory/contracts.ts","packages/domain/src/inventory/item-stock-workspace.ts","packages/domain/src/inventory/workspace.ts","packages/postgres-provider/src/inventory-count-read-model.ts","packages/postgres-provider/src/stock-bin-read-model.ts","packages/postgres-provider/src/warehouse-of.ts","test/architecture/repository-hygiene.test.ts","test/evidence/INV-BINS-1.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/helpers/reachability-producers.ts","test/postgres/fresh-tenant-full-replay-schema.snapshot.json","test/postgres/inv-bins.test.ts","test/unit/inv-bins.test.ts","test/unit/inventory-definition.test.ts","test/unit/workspace-contract.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/warehouse-of.ts","name":"warehouseOf"},{"path":"packages/postgres-provider/src/warehouse-of.ts","name":"containmentIndex"},{"path":"packages/postgres-provider/src/stock-bin-read-model.ts","name":"stockBinReadModel"},{"path":"packages/postgres-provider/src/inventory-count-read-model.ts","name":"inventoryCountReadModel"},{"path":"packages/domain/src/inventory/bins.ts","name":"stockBinQueries"},{"path":"packages/domain/src/inventory/item-stock-workspace.ts","name":"itemStockWorkspace"}]}
```
