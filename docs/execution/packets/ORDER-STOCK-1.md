# ORDER-STOCK-1 — Run configured buying and selling actions through inventory

Status: Local PostgreSQL proof passed. Full integration checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49083852940

## Claims

The application boots a release with eleven renamed commands. Receiving seven units and reserving and shipping three leaves four on hand. Repeating each of the three commands with the original key leaves one stored receipt and one invocation per action.

## Decisions

Use the same configured source in compiler and PostgreSQL tests. The latter starts a real application, uses the operation gateway and verifies the inventory CLI report against the two persisted transaction lines. The separate G2 decision records where the optional operation binding is exercised.

## Slices

The test keeps the supplied stock graph and grants. It changes the command IDs and all references, then issues fresh confirmation for each invocation. It checks the two exact lines in source documents, balances and integrity.

## Controls

Astra found that the same trust IDs can appear on two receipt rows. The corrected test queries by invocation or submitted key within the tenant and environment and checks that the sole row has both originals. It also checks the only receipt and shipment movement quantities are +7 and −3.

## Gates

Astra accepted a9966c406. The real PostgreSQL test passed and ran again with the accounting change. Language coverage preflight, the previously failing strict-mode control and the compiler lookup test passed.

## Test it yourself

Run `node --import tsx --test --test-name-pattern='released order actions receive' test/postgres/inventory-reconciliation-shipments.test.ts`.

## Filed

This proves configured operation execution on supplied records. A signed-in owner still needs to declare and publish the records, fields, operations and grants.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ORDER-STOCK-1","base":"34141c5c57c5631a9a6acf68686a20f3db1453a6","head":"a9966c4069d7fcd1f0cb17bf628fab1d463171b2","changedPaths":["test/fixtures/g2/language-conformance/decisions/ORDER-RELEASE-1.json","test/helpers/configured-order-source.ts","test/postgres/inventory-reconciliation-shipments.test.ts","test/unit/sales-definition.test.ts"],"symbols":[{"path":"test/helpers/configured-order-source.ts","name":"configuredOrderSource"}]}
```
