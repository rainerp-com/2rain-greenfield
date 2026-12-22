# ORDER-SHIPMENT-BOOKS-1 — Book the cost of a shipment against funded inventory and restore its exact journal

Status: Merged in [PR #292](https://github.com/rainerp-com/2rain-greenfield/pull/292) at `99370c0f7`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49155591585).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49135067151

## Claims

An enrolled company can designate an active cost-of-sales account and post a released shipment from fully funded stock in one currency. Its journal debits cost of sales and credits inventory. Full reversal mirrors the amounts and accounts. Neither creates or consumes receipt clearing rights.

## Decisions

The stock adapter follows the approved effect. The company mapping is immutable and requires setup authority. Costs come from signed quantities and integer amounts in the locked company and item pools. The calculation splits cents in stable line order with one rounding on open pools and exact exhaustion of depleted pools. A held restoration cannot fund a receipt reversal. An outstanding shipment prevents reversing a contributing receipt. The accounting day cannot precede the release supplying its value.

## Slices

[The original test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49122750502) stopped before the journal. [The working example](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49125543761) received 7 at CAD 3.25 and shipped 3 through renamed operations. It checked CAD 9.75 expense, CAD 13 remaining, CAD 22.75 clearing, exact reversal, and no second journal after retry. [Additional checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49129275892) included fractional amounts, overdraw, timestamp ties, hold release dates and offsetting component errors.

## Controls

See [the controls](../../../test/evidence/ORDER-SHIPMENT-BOOKS-1.expected-red.json) for funding, rounding, reversal, release day and reconciliation. The rollback-only probes isolate allocator and journal checks. They use the test database owner. The operational receive, reserve, ship and undo calls use the released actions. The original receipt controls follow their live function definitions. The [companion line probe](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49131443238) verified that reconciliation names the damaged movement after an earlier intact line. Its [negative control](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49131448604) also passed. The other targeted controls ran in [the initial set](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49126988566), [return checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49128648866) and [release checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49129280509).

## Gates

Astra accepted `9c624c1a2`. The final review covered funding dates after concurrent releases and attribution to a specific damaged movement. Schema generation applied all 164 migrations. Two full runs exhausted the 30-minute inventory job after the first 23 checks. Moving the unchanged fulfillment file to general shard 81 puts its estimated load at 450 of 480 seconds. The local reachability suite passed all 21 checks. The complete matrix passed under the same time limits. [Inventory posting](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49135067151/job/151147001960) took 24 minutes and 14 seconds. [Shard 81](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49135067151/job/151147006418) ran the fulfillment case and passed all nine tests.

## Test it yourself

Run `node --import tsx --test test/postgres/inventory-reconciliation-shipments.test.ts test/postgres/stock-books-receive.test.ts`.

## Filed

The signed-in owner still needs to create these relationships and choose the actions from blank. The exercise uses supplied record types and a separate setup call. It confirms shipment identity and revision and prices the locked pool during posting. A reviewed amount and a reviewed decision to post or hold remain open. Mixed currencies, partial returns and revaluation are outside this step.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ORDER-SHIPMENT-BOOKS-1","base":"2f90cee39f0aa8b4f71742443eae4697dbf47a3c","head":"9c624c1a2795db34371eb6686978fb68408031bf","changedPaths":["db/migrations/0164_stock_books_ship.sql","db/schema.snapshot.json","docs/execution/packets/ORDER-SHIPMENT-BOOKS-1.md","packages/postgres-provider/src/inventory-posting-service.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/INV-BOOKS-RECEIVE.expected-red.json","test/evidence/ORDER-SHIPMENT-BOOKS-1.expected-red.json","test/evidence/X22-S1B-RAILS.expected-red.json","test/postgres/fulfillment.test.ts","test/postgres/inventory-reconciliation-shipments.test.ts"],"symbols":[{"path":"test/postgres/inventory-reconciliation-shipments.test.ts","name":"bookAndReverseShipment"},{"path":"test/postgres/inventory-reconciliation-shipments.test.ts","name":"checkShipmentRounding"}]}
```
