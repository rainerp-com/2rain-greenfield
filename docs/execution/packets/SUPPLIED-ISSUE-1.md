# SUPPLIED-ISSUE-1 — Issue uses the invoice’s company

An order for one chair leads to a bill for 40. Someone checks it and says yes.
If the line or the order line can now be found only in another company, Issue stops.
Even the same ID, revision and amount in that company cannot stand in for it.
When the original line and order line are present again, Issue can go ahead.

Status: BUILT, awaiting independent review
CI tier: pull request

## What changed

1. The existing Issue block uses the company from the stored header. Both review and issue read the lines, amounts, words and account choices there.
2. The header lock, change, counterparty and date reads check that company. Two live source headers with the same ID still stop an unqualified request.
3. Source revisions and the values a draft depends on are checked in that company. Only its live claims supply conditions. A source key includes the record type.
4. Bill and credit numbers for these lookups come from the selected company. The existing rights checks remain in place.

The repair follows WORDS-PLAIN at ed852e9a84. The issuing company comes from the existing operation. There is no new setting, right, database function, grant, tax treatment or business-specific rule.
This is a Critical money change. Cancellation and agreed prices are checked separately under BILLED-STANDS-COMPANY-1.

## Proof

The new PostgreSQL case in `invoice-words.test.ts` uses a made-up order type. Only the isolated fixture can move a row between companies. Each attempt uses the ordinary Issue operation and the same reviewed values.

- `supplied-issue-company-line` takes the company out of the line read. The case expects the lines to have changed.
- `supplied-issue-company-source` takes the company out of the source lock. The case expects the source to have changed.
- `tp1-end-asked-at-issue` still skips the end-of-service check when the control runs. It now names the company argument.

Formatting, lint of the changed files and the patch check passed on 2c3bc9d6ae. Hosted run 53120964266 passed the build, typecheck and seven PostgreSQL files. The eighth exposed a fixture that gave a saved revision no matching invocation. At 1f2896fd2e it copies both sides of the original save. Run 53122009595 passed that file with the expectations for retained and changed words unchanged.
The first control run found an older target that had moved. At 9568ea41a0 all 10,413 targets matched and the shared files were current. Hosted run 53121080369 passed the moved control and 53121397437 passed both new controls.
The focused record check matched all eight paths and both symbols. It also reported the pre-existing duplicate BILLING-RULES-REDO-1 ledger entry.

## Test it yourself

Draft an invoice with Bill lines on an order. Read the amount and issue it.
For the company collision, run `node --import tsx --test test/postgres/invoice-words.test.ts` in a test checkout with PostgreSQL and the browser prepared. Look for “Issue needs its own invoice line and its own source in this company”.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "SUPPLIED-ISSUE-1",
  "base": "ed852e9a84d2d9bc198a49085552126e08cc54f4",
  "head": "1f2896fd2e831a51d6cfa382f7f237731256bb2e",
  "changedPaths": [
    "packages/postgres-provider/src/docgen-bill.ts",
    "packages/postgres-provider/src/docgen-open-drafts.ts",
    "packages/postgres-provider/src/line-stock-position-read.ts",
    "packages/postgres-provider/src/open-item-capability-executor.ts",
    "test/evidence/SUPPLIED-ISSUE-1.expected-red.json",
    "test/evidence/TIME-PRICE-1.expected-red.json",
    "test/postgres/bill-taken-credits.test.ts",
    "test/postgres/invoice-words.test.ts"
  ],
  "symbols": [
    { "path": "packages/postgres-provider/src/docgen-open-drafts.ts", "name": "recordNumbers" },
    { "path": "packages/postgres-provider/src/open-item-capability-executor.ts", "name": "OpenItemCapabilityExecutor" }
  ]
}
```
