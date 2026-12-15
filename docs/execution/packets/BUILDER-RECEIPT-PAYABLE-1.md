# BUILDER-RECEIPT-PAYABLE-1 — Compose a receipt payable from the existing charge and open item blocks

Status: Merged in [PR #319](https://github.com/rainerp-com/2rain-greenfield/pull/319) at `432d6bca4`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49543051595).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49517238558

## Claims

The structured builder combines a payable header with priced lines linked to the order, receipt and product. Each draft names an account type referenced by the order and a bill prefix.

## Decisions

Reuse the charge and open item proposals. Preserve the stock posting links and replay the pinned proposal. Keep the ordinary signed-in expense path separate.

## Slices

The [staff test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49502314525/job/152397009818) installed the composed design, matched five units at CAD 4, refused an incorrect supplier and product independently and kept the receipt out of expenses.

## Controls

Band A. [Six controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49502323269) cover the chosen prefix, order account reference, stock bindings and the stored product, supplier and expense checks.

## Gates

Astra accepted `502cb3b83`. All 14 local checks, four focused unit tests and two PostgreSQL tests passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stored-charge.test.ts`.

## Filed

Only a structured proposal. An owner cannot yet publish this payable in the signed-in builder. It provides no new posting authority, clearing or payment.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RECEIPT-PAYABLE-1","base":"c5890474d2b3a7c1a2a25ad6506feeb980c4a8aa","head":"502cb3b830c11777f7aa2b1e7d9772a35781eadc","changedPaths":["packages/customization/src/linked-document-draft.ts","test/evidence/BUILDER-RECEIPT-PAYABLE-1.expected-red.json","test/helpers/builder-incoming-match.ts","test/helpers/staff-stored-charge.ts","test/postgres/staff-stored-charge.test.ts","test/unit/document-match-customize.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"draftReceiptPayable"}]}
```
