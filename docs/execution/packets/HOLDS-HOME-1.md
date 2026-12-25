# HOLDS-HOME-1 — Goods are held for any record without the built-in shipment and sales order being there

Status: BUILT (joined by batch 263; full CI green there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51454478342
Branch `packet/HOLDS-HOME-1` from `packet/BATCH-261` (merged again at `1d16fd43a`); `packet/BATCH-262` merged at `06f7fbf35` (all four pieces, before its review's repairs). Critical: stock figures, one read-only migration, **0270** (0269 on its own branch). No reader, permission, grant, role, change kind or AI exception.

## What exists, what was missing, the slice
- **Exists:** "Hold stock" on an owner's lines writes the supplied reservation rows (`line-stock-hold.ts`). Everything that read them asked `fulfillmentBinding`, which answers "nothing" when there is no built-in shipment.
- **Missing:** without a shipment nothing could be held, and three places said nothing at all: the check of the holds, their rebuild, and the numbers free at a place.
- **Slice:** one binding for the hold alone (`stockHoldBinding`); every reader of holds moved to it; the two stock lists without the built-in order lines; a written exit list of what still leans on the built-in orders.
- **What an owner gets today: nothing visible.** This cuts a wire so that the built-in orders can go later. Every figure and word stays the same; the authored application is byte for byte the same.

## What changed
- `fulfillment.ts`: `stockHoldBinding` finds hold, balance, movement, posted balance, item, place and company. `fulfillmentBinding` builds on the same parts. With a shipment the answer IS the shipping binding, so what was shipped of a hold still counts. One of the two types without the other, two of one, or a balance that does not name its hold is refused. The link to an order line is optional.
- Moved, one commit each: `line-stock-hold.ts` and `fulfillment-lifecycle.ts` (without the link every hold is an owner's), the reservation's own Release (`fulfillment-capability-executor.ts`), `release-verification-service.ts`, `stock-numbers-read.ts`, the check and the rebuild (the shipped half stays, where there are shipments), `inventory-posting-service.ts`, `reserved-unit-refusal.ts` (without sales orders the hold's own number).
- **0270** (0269 on its own branch) restates `arrival_holds_stranded` of 0260. Red before: `22004: null values cannot be formatted as an SQL identifier` when "ordered for" was taken off; now the usual sentence.
- Looked at, nothing to change: 0242 and 0259 (they find the holds by the ending of the ID and use no order link), `inventory-write-invariants.ts`, `reservation-line-figures.ts`.
- **Lists:** without purchase or sales orders their figure is left out with its column and out of each total, never 0; "Suggested" then reads "Suggested (reorder up to less projected)". On order and Committed come with the first owner-built flow of that direction (`apply/item-flow.ts`). No filter named such a figure.

## The exit list (`test/architecture/built-in-orders-exit.test.ts`), may only become shorter
- **10 of the 33 steps** of the three-in-one company can be taken without the two modules, and what is left compiles; **23 fail**.
- All 23 come from ONE wire, the average cost, which names goods receipts and vendor bills. Sales orders fail for it too, not for the price finder as the design supposed. Its two reads and its page go as well.
- **Without the sales module alone all 33 steps work and the company compiles**, a test of its own. Sales can go before purchasing, once the price finder and the customer's page have a home.
- The price finder is on the list by a change of its own ("one supplied catalog with dated prices"); the customer's page by `party_credit_get`.
- The holds themselves: their pages stand under Sales orders and their list adds what was shipped. The experiment mends these by hand.

## Not in this slice: moving the two types to the stock module
It gives nobody anything while both modules are there and changes the shipped application. Found: the table's name comes from the type's ID, so no storage moves; `reservation_order_line` must stay with sales; `reservation_list` needs its shipped figure taken off and the five pages another owner page. Tests that compile one module alone must change with it: `sales-definition`, `report-company-access`, `module-storage-transition`, `surface-grammar-conformance`.

## Proof
- `holds-without-shipment` (no sales module at all): hold, take, cancel, arrival, a lowered line, the last piece on two connections in a forced order, the check, the rebuild, a held number, the name in a refusal. `holds-ordered-for-removed`: Customize's own service, Stock by item as served, "Let go", the refused rollback.
- **Same figures:** `holds-equal-figures` has one history with both kinds of order (hold, part shipped, taken, released, merged item, numbered unit) against figures worked out by hand. It passes unchanged on `packet/BATCH-261` b6ec2c682, before this packet, and here.

## Controls (all in `test/evidence/HOLDS-HOME-1.expected-red.json`)
Run red and restored on the merged tree, 8: `holds-unchecked-without-shipment`, `holds-not-rebuilt-without-shipment`, `shipped-part-of-a-hold-forgotten` (the equal figures), `last-piece-held-twice`, `held-goods-taken-without-shipment`, `held-number-free-without-shipment`, `half-a-hold-read-as-none`, and `rollback-counts-every-hold` (PART-FOR-JOB-1), which follows its function to 0269.
Re-pointed because their text moved, red and restored before the merge of 262: `bom5-c1-no-flow-bytes-differ`, `bom5-c10-hidden-column-throws`, `bom5-c11-relabel-overwritten`, `hold-release-own-record-once`, `hold-release-company`, `unit-stock-slip-lock-order`.

## Gates
On the merged tree, in the sandbox: typecheck, ESLint and Prettier on touched files, `regen-shared --check`, the expected-red manifests (6,194 entries): clean.
- **PostgreSQL, 25 files, all green:** the three new ones (8, 1, 1), `part-for-record-` hold, races, sent-back, rollback, pages, `line-stock-hold`, `-window`, `hold-writers`, `fulfillment`, `packing-retrieval`, `inventory-reconciliation`, `-shipments`, `booked-stock-orders`, `booked-number`, `put-back-numbered`, `stock-tracking`, `merge-stock`, `replenishment`, `item-flow`, `three-in-one-distribution`, `three-in-one-together`, `composed-application-verification` (one of its tests has 30 s for a child process and ran out of time beside four other suites; alone 19 of 19).
- **Unit, compiler, integration, 17 files green** on the merged tree; before the merge 165 files that touch this code, all green once the two timing files ran alone, but for one figure of `performance-budget`, which wants a machine 90.0% idle and saw 89.9%.
- **Red in the sandbox, not from here:** `test-reachability` "every unit file once" and `repository-hygiene` "suite commands exactly cover" are red on 262 alone (above); tests of the docker guard and of files root may not write need another machine.
- `db/schema.snapshot.json` made again on 269 migrations: only `arrival_holds_stranded` differs.

## Not verified
- Hosted CI, a real model call, a browser. A release without EITHER module was compiled, not installed: receipts at cost need the vendor bills, so the PostgreSQL tests take out sales only.
- A company whose reservations were partly shipped and whose release then loses its shipments: such a hold counts in full and the check reports it. By ADR-0066 that is a re-baseline.

## For the integrator
- `HoldColumns.orderLine` is now `own`, a ready piece of SQL: a branch that adds `AND ${cols.orderLine} IS NULL` must write `${cols.own}`. `lineStockHoldIdentities` and STEPS-1's place in `release-verification-service.ts` are untouched.
- HAS-NOW-1 in `inventory-posting-service.ts`: `binding.holds` for holds, `binding.fulfillment` only for shipments. A later restatement of `arrival_holds_stranded` starts from 0270.
- **262's own, not touched here:** its `package.json` lists `approved-linked-step` and `record-move-after` in two unit parts, so `test-reachability` ("covers every unit file once") is red on 262 too.
- A join that adds a step to the three-in-one company may add its line to the exit list, with the wire; a packet may not.

## Test it yourself
1. Nothing looks different. On a job whose lines take stock, press the step that holds: Stock by item shows Reserved up and Available down, as before.
2. Reserve the same item for a built-in sales order: both count.
3. `node --import tsx --test test/architecture/built-in-orders-exit.test.ts` prints the wires that are left.

## Decisions
- With a shipment in the release the hold binding is the shipping binding, whole: a malformed shipment still refuses, as today.
- The exit test's second list names steps, with the wire beside each: the platform's words for a failed draft say too little.
- The application without the modules is built by a test helper from the shipped definition; no product code does it.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "HOLDS-HOME-1", "base": "06f7fbf354c2b540d9f6bee5915199f0612cfade", "head": "203fe36ece98f210dd97799e54d14d6a1006a514", "changedPaths": [".github/workflows/ci.yml", "db/migrations/0269_holds_without_order_link.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "docs/execution/packets/HOLDS-HOME-1.md", "package.json", "packages/customization/src/apply/item-flow.ts", "packages/domain/src/app/builder.ts", "packages/domain/src/app/list-declarations.ts", "packages/postgres-provider/src/fulfillment-capability-executor.ts", "packages/postgres-provider/src/fulfillment-lifecycle.ts", "packages/postgres-provider/src/fulfillment-projections.ts", "packages/postgres-provider/src/fulfillment.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/inventory-reconciliation-service.ts", "packages/postgres-provider/src/line-stock-hold.ts", "packages/postgres-provider/src/release-verification-service.ts", "packages/postgres-provider/src/reserved-unit-refusal.ts", "packages/postgres-provider/src/stock-numbers-read.ts", "test/architecture/built-in-orders-exit.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BOM-5.expected-red.json", "test/evidence/CUSTOM-RESERVATION-SOURCE-1.expected-red.json", "test/evidence/HOLDS-HOME-1.expected-red.json", "test/evidence/PART-FOR-JOB-1.expected-red.json", "test/evidence/UNIT-STOCK-1.expected-red.json", "test/helpers/holds-world.ts", "test/helpers/part-for-record-designs.ts", "test/helpers/reachability-producers.ts", "test/helpers/three-in-one-setup.ts", "test/helpers/without-built-in-orders.ts", "test/postgres/holds-equal-figures.test.ts", "test/postgres/holds-ordered-for-removed.test.ts", "test/postgres/holds-without-shipment.test.ts", "test/unit/stock-hold-binding.test.ts", "test/unit/stock-lists-without-orders.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/fulfillment.ts", "name": "stockHoldBinding"}, {"path": "packages/postgres-provider/src/fulfillment.ts", "name": "holdOrderLineColumn"}, {"path": "packages/postgres-provider/src/fulfillment.ts", "name": "shippingOf"}, {"path": "test/helpers/without-built-in-orders.ts", "name": "withoutBuiltInOrders"}, {"path": "test/helpers/three-in-one-setup.ts", "name": "tryStepsOn"}]}
```
