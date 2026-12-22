# ORDER-RECEIPT-ORIGIN-1 — Follow the selected order line through receipt and reversal

Status: Merged in [PR #308](https://github.com/rainerp-com/2rain-greenfield/pull/308) at `5e7427a38`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49383169169).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49291784170

## Claims

A receipt can select its required order line reference on the existing inbound graph. Posting, reversal, valuation and supplier comparison use the selected link.

## Decisions

Reader 122 adds orderAction/v4 on the inbound post. Store the link beside the item, unit, quantity and cost mapping. Check endpoints, physical column, same-company foreign key and ownership. Keep previous versions unchanged. Refuse addition, removal and remapping on an existing line.

## Slices

The [database suite](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49287015657/job/151644404158) passed six cases. SQL observed the selected order line on a receipt and reversal without a supplied link. Seven units at CAD 3.25 booked CAD 22.75 once and reversed in full. A separate receipt with a posted supplier bill allocated CAD 7 of freight for an estimated inventory value of CAD 29.75.

## Controls

Band A. Two initial controls did not distinguish duplicate IDs from column aliases or exercise the billed charge join. A separate duplicate column and a live charged bill [resolved both](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49287024033). [All 18 controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49289451041) checked the final change.

## Gates

Astra accepted `004005cd0`. All 14 local preflight steps passed.

## Test it yourself

Run `node --import tsx --test test/postgres/inventory-reconciliation-shipments.test.ts`.

## Filed

The release is developer-authored. Header, parent, quantity projection and order line families remain supplied. The freight figure is an operational estimate. This test does not post freight to the ledger or exercise owner selection in Customize.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ORDER-RECEIPT-ORIGIN-1","base":"2ed271a76d96db9fa180b552a1d1b235d88238b8","head":"004005cd0b2ab8747460bca6741e027844c953cd","changedPaths":["packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/order-action-routes.json","packages/canonical-model/src/order-action.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/order-stock-lines.ts","packages/compiler/src/storage.ts","packages/postgres-provider/src/commercial-read-model.ts","packages/postgres-provider/src/document-stock-cost-inputs.ts","packages/postgres-provider/src/goods-receipt.ts","packages/postgres-provider/src/inventory-valuation-read-model.ts","packages/postgres-provider/src/receiving-read-model.ts","test/evidence/ORDER-RECEIPT-ORIGIN-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/ORDER-RECEIPT-ORIGIN-1.json","test/helpers/configured-order-source.ts","test/postgres/inventory-reconciliation-shipments.test.ts","test/unit/sales-definition.test.ts"],"symbols":[{"path":"packages/canonical-model/src/order-action.ts","name":"orderReceiptOrigins"},{"path":"packages/compiler/src/order-stock-lines.ts","name":"receiptOriginMatches"}]}
```
