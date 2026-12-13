# ORDER-RELEASE-1 — Route buy and sell actions by the published operation catalog

Status: Astra accepted 5d2ee741e. Full checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49083852940

## Claims

1. Each engine may declare a complete v1 action set on its existing stock graph. The catalog carries the version and action. Legacy operation names apply only to an engine without bindings.
2. Compilation, activation and request admission compare action, permission, role exclusions, approval, read-back and write bounds to the original declaration. An old operation ID cannot switch actions or engines.
3. Configured actions require operation reader 118 even alongside quantity entry. The request loader recognizes a configured action independently of a formula projection.

## Decisions

The existing six inbound and five outbound grant and record contracts stay in force. The versioned declaration can rename the operations without changing those contracts. The two line actions share a permission and differ in whether they may reduce to the recorded fact or apply an approved value. Check the write bound as well as the permission.

## Slices

A local test compiles the composed application with eleven new operation IDs. Both lookups select the correct actions on the compiled storage target and refuse old IDs. The test verifies rejection after dropping only the restricted role from the cancel operation. This is a compiler and routing proof. It does not execute stock movements.

## Controls

The local expected-red runner reproduced and restored all nine ORDER-RELEASE-1 controls covering the floor, quantity entry, incomplete sets, permission, write bound, both lookups, a cross-engine collision and a dropped role exclusion.

## Gates

The combined purchase and sales definitions, reader registry and architecture checks passed 182 tests during implementation. The added release test passed after the reader and role fixes. Astra identified the cross-engine collision, quantity floor, outbound-only feature check and excluded role drift. The restricted cancellation test failed before the role fix and passed afterward.

## Test it yourself

Run `node --import tsx --test --test-name-pattern='released order actions' test/unit/sales-definition.test.ts`.

## Filed

The [inventory](ORDER-STOCK-1.md) and [receipt accounting](ORDER-STOCK-BOOKS-1.md) tests use the supplied records. Bind owner-defined records, fields, state edges and posting roles to the selected operation. Carry the selected graph into stock and ledger execution and replay. Verify both cycles from a blank workspace through the signed-in builder.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ORDER-RELEASE-1","base":"5ddb13b99d6209139eb64e18ed5e149d942e4d97","head":"5d2ee741e293cc2ce54e75f35d9429747bf2a334","changedPaths":["packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/order-action-routes.json","packages/canonical-model/src/order-action.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/document-posting-admission.ts","packages/compiler/src/projections.ts","packages/postgres-provider/src/fulfillment-capability-executor.ts","packages/postgres-provider/src/receiving-capability-executor.ts","packages/postgres-provider/src/release-repository.ts","packages/postgres-provider/src/request-runtime-view-service.ts","packages/runtime/src/semantic-operation-gateway.ts","test/evidence/ORDER-RELEASE-1.expected-red.json","test/unit/sales-definition.test.ts"],"symbols":[{"path":"packages/canonical-model/src/order-action.ts","name":"orderActionCatalog"},{"path":"packages/canonical-model/src/document-posting-engines.ts","name":"postingReaderMatches"},{"path":"packages/compiler/src/document-posting-admission.ts","name":"documentPostingReleaseProblem"}]}
```
