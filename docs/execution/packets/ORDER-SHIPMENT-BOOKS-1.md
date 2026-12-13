# ORDER-SHIPMENT-BOOKS-1 — Book the cost of a shipment against funded inventory and restore its exact journal

Status: Confirmed buy and sell posting in focused tests. Integrated checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49130583113

## Claims

An enrolled company can designate an active cost-of-sales account and post a released shipment from fully funded stock in one currency. Its journal debits cost of sales and credits inventory. Full reversal mirrors the amounts and accounts. Neither creates or consumes receipt clearing rights.

## Decisions

The stock adapter follows the approved effect. The company mapping is immutable and requires setup authority. Costs come from signed quantities and integer amounts in the locked company and item pools. The calculation splits cents in stable line order with one rounding on open pools and exact exhaustion of depleted pools. A held restoration cannot fund a receipt reversal. An outstanding shipment prevents reversing a contributing receipt. The accounting day cannot precede the release supplying its value.

## Slices

[The original test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49122750502) stopped before the journal. [The working example](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49125543761) received 7 at CAD 3.25 and shipped 3 through renamed operations. It checked CAD 9.75 expense, CAD 13 remaining, CAD 22.75 clearing, exact reversal, and no second journal after retry. [Additional checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49129275892) included fractional amounts, overdraw, timestamp ties, hold release dates and offsetting component errors.

## Controls

See [the controls](../../../test/evidence/ORDER-SHIPMENT-BOOKS-1.expected-red.json) for funding, rounding, reversal, release day and reconciliation. The rollback-only probes isolate allocator and journal checks. They use the test database owner. The operational receive, reserve, ship and undo calls use the released actions. The original receipt controls follow their live function definitions.

## Gates

Astra accepted `8e2ef35e9`. The final review covered funding dates after concurrent releases and attribution to a specific damaged movement. Schema generation applied all 164 migrations. The full run is linked above.

## Test it yourself

Run `node --import tsx --test test/postgres/inventory-reconciliation-shipments.test.ts test/postgres/stock-books-receive.test.ts`.

## Filed

The signed-in owner still needs to create these relationships and choose the actions from blank. The exercise uses supplied record types and a separate setup call. It confirms shipment identity and revision and prices the locked pool during posting. A reviewed amount and a reviewed decision to post or hold remain open. Mixed currencies, partial returns and revaluation are outside this step.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ORDER-SHIPMENT-BOOKS-1","base":"a1cf6d3180afcd1b1420058c9c96c350ed51ed57","head":"8e2ef35e9a59f3abbb6ccdeb2244ad2209f0bf7a","changedPaths":["db/migrations/0164_stock_books_ship.sql","db/schema.snapshot.json","packages/postgres-provider/src/inventory-posting-service.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/INV-BOOKS-RECEIVE.expected-red.json","test/evidence/ORDER-SHIPMENT-BOOKS-1.expected-red.json","test/evidence/X22-S1B-RAILS.expected-red.json","test/postgres/inventory-reconciliation-shipments.test.ts"],"symbols":[{"path":"test/postgres/inventory-reconciliation-shipments.test.ts","name":"bookAndReverseShipment"},{"path":"test/postgres/inventory-reconciliation-shipments.test.ts","name":"checkShipmentRounding"}]}
```
