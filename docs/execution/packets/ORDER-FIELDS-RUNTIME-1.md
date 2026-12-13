# ORDER-FIELDS-RUNTIME-1 — Use the published stock fields in receipt and shipment posting

Status: Local checks passed. Hosted checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49108055234

## Claims

An orderAction/v2 post declares which item, unit and quantity to use. Receiving and shipping use the released fields without a command or caller supplying their identities.

## Decisions

Keep the current order relationships, movement records and permission checks. The compiler stores field IDs by line and checks them against their typed storage and the parent relationship. The operation reader moves to 119 for v2. Earlier releases retain their existing reader and storage. Changing or dropping the mapping on an existing line is refused to preserve posted history.

## Slices

With six renamed fields and eleven renamed actions the PostgreSQL test received seven, reserved and shipped three, replayed each command and reconciled four on hand. The test verified stored keys, movement sources and the reconciliation report. This passed locally before the exact parent check. Focused tests then checked the parent identity, a swapped physical column and a shared column. The first hosted run passed the database jobs. The [tablet fixture](MAP-FIXTURE-1.md) timed out in a separate browser job. Both browser jobs then passed. The [advancement split](ADVANCEMENT-BALANCE-1.md) addresses the remaining database timeout.

## Controls

Fourteen order-fields controls distinguish the reader, missing or substituted field sets, column ownership, exact parent link and physical column, both operation lookups, history and binding. The seven earlier line-fields controls continue to exercise the same shared resolver. The omission control retains the valid receipt fields and drops only the shipment selection.

## Gates

Astra accepted `b1bd369b2`. Astra also accepted the integrated production changes at cdd203bc0. The final change isolates the omission test. The local unit and architecture run passed 170 cases during development. Type checking, boundaries and language coverage ran locally during implementation. Full checks are linked above.

## Test it yourself

Run `node --import tsx --test --test-name-pattern='six renamed stock fields' test/postgres/inventory-reconciliation-shipments.test.ts`.

## Filed

These tests use existing graphs, configured test input, grants and seeded data. The owner still needs to create the order types, publish their links, and reconcile posting to the books from a blank workspace.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ORDER-FIELDS-RUNTIME-1","base":"677dbc08c3927e159f441ac2f5ebad4cce563d25","head":"b1bd369b2e73f319336bb51fb10d2737e12e794d","changedPaths":["docs/execution/packets/ORDER-STOCK-REVERSE-1.md","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/order-action-routes.json","packages/canonical-model/src/order-action.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/document-posting-admission.ts","packages/compiler/src/index.ts","packages/compiler/src/order-stock-lines.ts","packages/compiler/src/storage.ts","packages/postgres-provider/src/fulfillment-capability-executor.ts","packages/postgres-provider/src/receiving-capability-executor.ts","packages/postgres-provider/src/stock-line-fields.ts","test/evidence/ORDER-FIELDS-RUNTIME-1.expected-red.json","test/evidence/ORDER-STOCK-FIELDS-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/ORDER-FIELDS-RUNTIME-1.json","test/helpers/configured-order-source.ts","test/postgres/inventory-reconciliation-shipments.test.ts","test/unit/sales-definition.test.ts"],"symbols":[{"path":"packages/compiler/src/order-stock-lines.ts","name":"orderStockLinksMatch"},{"path":"packages/compiler/src/order-stock-lines.ts","name":"resolveStockLineColumns"},{"path":"packages/canonical-model/src/order-action.ts","name":"orderStockLines"}]}
```
