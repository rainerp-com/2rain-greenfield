# ORDER-COST-READS-1 — Read the released receipt cost in valuation and supplier comparison

Status: Merged in [PR #306](https://github.com/rainerp-com/2rain-greenfield/pull/306) at `14509f3c4`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49325605205).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49268686919

## Claims

The inventory value and the bill comparison use the cost field selected for the receipt. The compiler verifies that the authorized query includes the selected fields before it offers valued issues.

## Decisions

Resolve the entity and field role using the operation catalog or matching storage snapshot. Keep the supplied ID for an unbound role. A missing value in a bound column never substitutes another field.

## Slices

The [two database suites](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49257828904) passed all eight cases. A manager saw seven units, CAD 22.75 total and CAD 3.25 each. The bill comparison showed CAD 3.25 received against CAD 3 agreed. A separate test selected the physical columns and withheld the read when the chosen rate was omitted.

## Controls

Band A. [Five controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49259723501) cover configured operands, a missing selection, a substituted cost column, the inventory report and the bill comparison.

## Gates

Astra accepted `a87ed29a9`. The [valued issue and return](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49259732787) passed after column extraction. A test JSON import now matches the test module settings. All 14 preflight steps passed.

## Test it yourself

Run `node --import tsx --test test/postgres/inventory-reconciliation-shipments.test.ts`.

## Filed

The reported order and cost use a configured test release. The comparison does not approve a variance or post the supplier bill. The separate stock issue test uses the supplied column names.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ORDER-COST-READS-1","base":"f4d005576f9cfd58d51dc241d9d4fd8181c316b2","head":"a87ed29a9a9dbbdc3e24fefac0e1f9d36202a795","changedPaths":["packages/canonical-model/src/order-action.ts","packages/compiler/src/document-stock-dependencies.ts","packages/postgres-provider/src/commercial-read-model.ts","packages/postgres-provider/src/document-stock-cost-inputs.ts","packages/postgres-provider/src/inventory-valuation-read-model.ts","test/evidence/ORDER-COST-READS-1.expected-red.json","test/postgres/inventory-reconciliation-shipments.test.ts","test/unit/sales-definition.test.ts"],"symbols":[{"path":"packages/canonical-model/src/order-action.ts","name":"orderStockFieldId"},{"path":"packages/postgres-provider/src/document-stock-cost-inputs.ts","name":"stockCostColumns"}]}
```
