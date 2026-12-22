# X9-RECEIVE-1 — Post an unpriced inflow from a declared document

Status: Merged in [PR #310](https://github.com/rainerp-com/2rain-greenfield/pull/310) at `82d722b03`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49430280183).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49326145891

## Claims

A developer can declare a reviewed, positive stock receipt from zero. It does not need a prior issue and never invents a cost.

## Decisions

Use the stock posting engine with documentStock/v4 and reader 123. Bind the receipt role and transaction type in storage version 8. Match the permission and filter of each confirmation read. Record an immutable, positive quantity-only fact and the business transition in one transaction.

## Slices

All [three PostgreSQL suites](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49309024327) passed. One approval added five units, and retries left five. A reservation and shipment consumed three. An ordinary purchase added one more. All six inventory checks agreed with three on hand. The exact receipt line passed both the balance and integrity checks.

## Controls

Band A. [Thirteen controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49312819342) include the existing stock enrollment check. The [eight final compiler controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49315134375) include the widened filter. The compiled permission and filter substitutions each failed a focused test before the correction.

## Gates

Astra accepted `7c3f47fcb`. All 14 local checks passed. The full run covers the regenerated migration inventory.

## Test it yourself

Run `node --import tsx --test test/postgres/document-stock-issue.test.ts`.

## Filed

This is a developer declaration. It carries no cost or stock journal. Companies enrolled in stock accounting refuse this route. The separate order in the reconciliation case uses supplied operations.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X9-RECEIVE-1","base":"6b6b37057cbf85aad9a801084d5cb752aea17d4e","head":"7c3f47fcbb6203e05ee445e5d66ac7cfe5fae318","changedPaths":["db/migrations/0166_document_stock_receive.sql","db/schema.snapshot.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/document-posting-schema.ts","packages/canonical-model/src/inventory-document-posting.ts","packages/canonical-model/src/inventory-legacy-routes.json","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/document-posting-admission.ts","packages/compiler/src/document-stock-dependencies.ts","packages/compiler/src/storage.ts","packages/postgres-provider/src/document-stock-executor.ts","packages/postgres-provider/src/document-stock.ts","packages/postgres-provider/src/inventory-posting-service.ts","packages/postgres-provider/src/inventory-reconciliation-service.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/BUILDER-ISSUE-BOOKS-1.expected-red.json","test/evidence/X9-RECEIVE-1.expected-red.json","test/helpers/document-stock-fixture.ts","test/helpers/document-stock-world.ts","test/postgres/document-stock-issue.test.ts","test/unit/inventory-definition.test.ts"],"symbols":[{"path":"packages/compiler/src/document-posting-admission.ts","name":"documentPostingReleaseProblem"},{"path":"packages/postgres-provider/src/document-stock.ts","name":"documentStockBinding"}]}
```
