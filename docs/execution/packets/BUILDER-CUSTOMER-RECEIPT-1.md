# BUILDER-CUSTOMER-RECEIPT-1 — Publish a customer receipt and apply it to a chosen invoice

Status: Merged in [PR #302](https://github.com/rainerp-com/2rain-greenfield/pull/302) at `31ddb6d8e`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49259355619).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49235509095

## Claims

After publishing a receivable, a signed-in author can choose it for a second proposal. The owner names the customer receipt, its numbering prefix and the allocation record. Issuing a receipt and applying it to the invoice are separate actions.

## Decisions

Resolve the posted debit receivable and customer from available record links. Require read access to both. Compose a credit receivable with an entered amount, a posting to undeposited funds and an application to the chosen debit type. Rebuild the posting before approval and include the live policy version in the signed terms.

## Slices

The [staff case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49224075873) starts without the order, invoice or payment types. Two separately approved proposals configure them. With four units shipped and two due, the invoice and receipt post CAD 33.06 each. Applying CAD 33.07 is refused. Applying CAD 33.06 leaves both balances at zero and one allocation. Retrying adds no journal or allocation. Stock still reconciles after both issues and returns.

## Controls

Band A. [Three receipt controls and the existing header epoch control](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49224214204) check the customer read, posting pin, chosen target and changed access. The first account mutation failed earlier because revenue cannot receive a payment. The [replacement](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49224725173) changes undeposited funds to another permitted account, cash, and fails at the exact assertion.

## Gates

Astra accepted `372e1e2d6`. Astra checked the offered choices, explicit terms, posting, application and test limits. The first full run found an unlisted preview button. We added that read-only control to the shell inventory. All eight tour checks passed and Astra accepted the updated tree. All 14 local preflight steps passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-planning.test.ts`.

## Filed

This is a signed-in configuration and operation gateway test. A fixture supplies purchasing, ledger accounts, stock posting setup and permission grants. The stock returns do not refund the customer. Owner configuration of these remaining steps is still open.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-CUSTOMER-RECEIPT-1","base":"66ace1755550ee9bb5a47a83a0c160e9f5a120a6","head":"372e1e2d6665fa8848b14358ea5a0fa2a70ecf11","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-CUSTOMER-RECEIPT-1.expected-red.json","test/evidence/BUILDER-DOCUMENT-HEADER-1.expected-red.json","test/helpers/staff-applied-receipt.ts","test/helpers/staff-issued-invoice.ts","test/postgres/staff-stock-planning.test.ts","test/unit/customization.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"draftCustomerReceipt"},{"path":"test/helpers/staff-applied-receipt.ts","name":"staffAppliedReceipt"}]}
```
