# BUILDER-BILL-PAYMENT-1 — Publish a supplier payment against an existing bill

Status: Merged in [PR #325](https://github.com/rainerp-com/2rain-greenfield/pull/325) at `3527a3fb3`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49722950834).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49671878821

## Claims

An owner can add a payment type and its application to a previously published supplier bill. The action respects the direction of the bill and requires visibility of both the bill and its supplier.

## Decisions

Use the released posting to choose the direction. Keep the incoming receipt path restricted to receivables. Reconstruct the settlement and its application at review. Publish the new definition only after separate approval.

## Slices

The [signed-in owner](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49667101821/job/152981130107) chose an existing stock bill, submitted the new payment and obtained separate approval. The active release contained the payment and its allocation to the selected bill. The ledger still contained just the original receipt.

## Controls

Band A. [Twelve controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49667112362) cover hidden targets, source and destination, direction, account role, posted debit, labels, stock terms and visible choices.

## Gates

Astra accepted `75a91f28c`. All 14 local checks, three hosted PostgreSQL cases, twelve controls and the full branch matrix passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts`.

## Filed

The test supplies permissions, accounts and the second approver. Publishing a definition did not issue the bill or send a payment.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-BILL-PAYMENT-1","base":"a3d87df7f43599c75ec03963d2f32d4454010922","head":"75a91f28c2b1c43dc9708cd7dc047a540b658286","changedPaths":["apps/web/src/component-registry.ts","apps/web/test/surface-runtime-contract.test.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-BILL-PAYMENT-1.expected-red.json","test/postgres/staff-receipt-payable.test.ts","test/unit/document-match-customize.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"staffSettlementTargets"},{"path":"packages/customization/src/linked-document-draft.ts","name":"draftSettlement"}]}
```
