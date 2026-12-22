# X9-RECEIVE-BOOKS-1 — Post a priced document receipt to inventory and clearing

Status: Merged in [PR #315](https://github.com/rainerp-com/2rain-greenfield/pull/315) at `f9efe63e4`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49478221234).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49386647949

## Claims

A company with stock accounting can enable an actual-cost receipt for its current release. A confirmed receipt debits inventory and credits the liability for goods received but not invoiced. A later issue can use the booked value.

## Decisions

Keep each action opt-in. Receipt setup needs inventory and clearing. Outgoing actions still need a cost of sales account. Use the reviewed amount and the existing journal writer. Track each nonzero posted line with a clearing entitlement. Reconcile its exact entry and credit and preserve the hold and zero-value outcomes.

## Slices

All [13 PostgreSQL tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49382225123/job/151983833565) passed. Five units at CAD 4 opened CAD 20 of inventory and a single CAD 20 clearing entitlement. Both retries returned the same transaction. Two units issued for CAD 8 left CAD 12 in inventory. A free unit produced no journal. A closed period held CAD 4. The CAD 16 of physical value reconciled to CAD 12 posted and CAD 4 held. The check also detected a displaced credit when totals were unchanged.

## Controls

Band A. [Focused controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49382716523) exercise route setup, disclosure, the credit link, the outgoing account requirement, a zero receipt, a held entry and the nonzero journal. The [initial controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49377077976) passed. Changing only the held price, the outcome total or the stored component was detected independently. Release rejected changes to the amount, movement quantity and receipt direction. [Held components](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49379427471) were checked separately. Existing controls now target the replacement functions.

## Gates

Astra accepted `612bcc9b3`. All 14 preflight steps passed. [PostgreSQL schema regeneration](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49382237851) changed only the current schema snapshot.

## Test it yourself

Run `node --import tsx --test test/postgres/document-stock-issue.test.ts`.

## Filed

The receipt was developer-configured. An administrator supplied the initial accounting settings and enabled each action. The next proof must use a signed-in owner design. The supplier bill, settlement, operational estimate and release of this held receipt remain outside the test.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X9-RECEIVE-BOOKS-1","base":"dd482c7bd741b498238d38f41d3d9b423c8f2180","head":"612bcc9b3360b851da5802f9bdf9ae3f0c335575","changedPaths":["apps/web/src/component-registry.ts","apps/web/test/surface-runtime-contract.test.ts","db/migrations/0169_document_receipt_books.sql","db/schema.snapshot.json","packages/customization/src/render.ts","packages/postgres-provider/src/document-stock-cost-inputs.ts","packages/postgres-provider/src/document-stock-executor.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/BUILDER-ISSUE-BOOKS-1.expected-red.json","test/evidence/INV-BOOKS-RECEIVE.expected-red.json","test/evidence/ORDER-SHIPMENT-BOOKS-1.expected-red.json","test/evidence/X22-S1B-RAILS.expected-red.json","test/evidence/X9-RECEIVE-1.expected-red.json","test/evidence/X9-RECEIVE-BOOKS-1.expected-red.json","test/helpers/actual-receipt-books.ts","test/postgres/document-stock-issue.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/document-stock-executor.ts","name":"DocumentStockExecutor"},{"path":"test/helpers/actual-receipt-books.ts","name":"actualReceiptBooks"}]}
```
