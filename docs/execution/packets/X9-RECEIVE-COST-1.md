# X9-RECEIVE-COST-1 — Use actual cost on an incoming stock document

Status: Merged in [PR #314](https://github.com/rainerp-com/2rain-greenfield/pull/314) at `37262d8c1`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49469266756).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49366896581

## Claims

A configured receipt records a required unit cost on each incoming line and a currency on the header. A later moving average issue uses the stored cost in the same company.

## Decisions

Keep quantity-only receipts on version 4. Version 5 requires actual cost, a stored currency and a reviewed component per movement. Operation reader 125 and storage dependencies 9 admit this contract. Freeze exact quantities and prices and allocate residual minor units once per document currency. Recheck under stock locks, compare against physical receipt fields in PostgreSQL and use the same immutable movement and component model as issue and return.

## Slices

In the [database case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49361910264/job/151911254089), five units at CAD 4 produced one CAD 20 receipt, including after retry. A later issue used two units and CAD 8, leaving three units and CAD 12. The [existing valued issue and return cases](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49361910264/job/151911254000) also passed.

## Controls

Band A. [Thirteen controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49362673536) check release admission, calculations, line identity and allocation. [Three database controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49362915332) cover price disclosure and the stored price and currency comparisons.

## Gates

Astra accepted `6f3ea8328`. All 14 preflight steps passed. [Schema snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49361921359) were regenerated against PostgreSQL.

## Test it yourself

Run `node --import tsx --test test/postgres/document-stock-issue.test.ts`.

## Filed

The fixture declares operations directly. There is no owner-facing price choice yet. The company has no automatic stock journals. Supplier matching, ledger entries and the separate operational estimate report remain open.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X9-RECEIVE-COST-1","base":"68d8a169eaf50ae0ae3333c9403f432ec7f3ea9c","head":"6f3ea8328a5f3a207d05239eabc6ef20185524fe","changedPaths":["db/migrations/0168_document_stock_actual.sql","db/schema.snapshot.json","packages/canonical-model/src/date-time-field.ts","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/document-posting-schema.ts","packages/canonical-model/src/document-posting.ts","packages/canonical-model/src/inventory-document-posting.ts","packages/canonical-model/src/item-flow.ts","packages/canonical-model/src/progress.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/document-posting-admission.ts","packages/compiler/src/document-stock-dependencies.ts","packages/compiler/src/storage.ts","packages/postgres-provider/src/document-stock-cost-inputs.ts","packages/postgres-provider/src/document-stock-cost.ts","packages/postgres-provider/src/document-stock-executor.ts","packages/postgres-provider/src/document-stock.ts","packages/postgres-provider/src/inventory-posting-service.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/X9-RECEIVE-1.expected-red.json","test/evidence/X9-RECEIVE-COST-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/X9-RECEIVE-COST-1.json","test/helpers/document-stock-fixture.ts","test/postgres/document-stock-issue.test.ts","test/unit/inventory-definition.test.ts","test/unit/inventory-valuation.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/document-stock-cost.ts","name":"freezeReceiptCosts"},{"path":"test/helpers/document-stock-fixture.ts","name":"pricedReceiptFixture"}]}
```
