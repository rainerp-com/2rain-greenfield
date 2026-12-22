# BUILDER-DEMAND-INVOICE-1 — Publish a receivable with an owner-designed order

Status: Merged in [PR #301](https://github.com/rainerp-com/2rain-greenfield/pull/301) at `b7ae26aee`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49246838659).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49223320192

## Claims

A signed-in owner can name an invoice, pick a line amount and set a numbering prefix on a new combined demand and stock plan. The invoice uses the chosen header relationship and stored currency. Generating a draft and issuing the invoice are separate decisions.

## Decisions

Compose a debit open item and a revenue posting with the existing line billing chooser. Match the exact document, counterparty and amount. Recompute the posting pin on approval. An invoice covers unbilled lines at their original amounts, independent of shipped quantities. Later lines can be billed separately. Zero amounts are skipped and negative amounts block billing.

## Slices

The [staff and billing cases](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49222463167) use a signed-in proposal, separate approval and staff operation grants. Changing Charge to Discount at either decision fails. After the first four units of six were issued, the customer invoice used CAD 33.06. Two units remained committed. The journal debited receivables and credited revenue. Retrying added no invoice or journal. Stock issue and both returns still reconciled.

## Controls

Band A. [Four controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49222343286) substitute another money field, accept an unpinned posting, replace a valid number prefix or drop the amount from the decision. A first mutation of the prefix format was also caught by schema validation. Replacing a valid prefix with another valid one isolates the choice.

## Gates

Astra accepted `66ace1755`. Astra requested clearer wording about new and skipped lines and proof during a partial issue. Both changes are included. All 14 local preflight steps passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-planning.test.ts`.

## Filed

This order has no payment configuration. The receipt and purchasing setup, permission grants and accounting setup are supplied. The staff test uses the operation gateway after approval. The separate preconfigured test still covers payment.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-DEMAND-INVOICE-1","base":"231013b1e1a875f465250c30c3079afdb2e143f8","head":"66ace1755550ee9bb5a47a83a0c160e9f5a120a6","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-DEMAND-INVOICE-1.expected-red.json","test/helpers/staff-booked-issue.ts","test/helpers/staff-issued-invoice.ts","test/postgres/staff-stock-planning.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"draftLinkedDocument"},{"path":"test/helpers/staff-issued-invoice.ts","name":"staffIssuedInvoice"}]}
```
