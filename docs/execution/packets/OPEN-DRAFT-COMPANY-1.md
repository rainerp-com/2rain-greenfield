# OPEN-DRAFT-COMPANY-1 — Which draft and bill the line belongs to

Status: BUILT
CI tier: pull request

## Claims

- A draft total includes only its own active lines. When the draft belongs to another company, the message gives neither its number nor its total.
- The stock account checks the company on the stored supply before counting a line billed whole. A credit on that line must belong to the company and point to that invoice and line type.
- The duplicate billing warning and the stock account use the invoice that holds the supplied line. Two invoice types can have a header with the same ID. Each keeps its own amounts and printed number.
- A credit claim without a recorded document type gives no number or amount when two credit types have the same ID. A hidden note cannot supply its number.

## Decisions

The stored link must start at the expected child type and end at the expected parent type. Two exact matches stop the read. Apply this to the draft, the credit and the links used to show what was invoiced for a record. For older claims, confirm the paper using the stored company, header and line together. If it cannot be identified, the refusal to bill twice still stands. The stock account withholds figures it cannot establish.

No permission, posting, tax treatment or stored claim changes. The wording checks still apply to the person reading the paper. Matching a credit ID against a hidden type checks identity alone.

## Checks

The targeted PostgreSQL probe passed before and after 13 deliberate faults. Each fault triggered its own assertion. The earlier control `return-credit-nothing-beside-a-credit` follows the new exact invoice check and still removes the credit mark. All 10,775 control targets matched the joined source on this branch.

The 36 tests in `line-account`, `record-invoiced-words` and `record-names` passed, as did formatting, lint and the ten targeted TypeScript checks. The hosted end-to-end files and controls are separate evidence.

## Test it yourself

Run `test/postgres/taken-claims.test.ts`. A local draft for 11 has a line for 937 in another company and an archived line for 111. Its label still says CAD 11.00. Two bill types with one header ID keep their own printed numbers. A duplicate pair gives no number. A credit of another invoice, a foreign line and a hidden note each exercise a separate check.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "OPEN-DRAFT-COMPANY-1",
  "base": "0dd6168246771cfb8a3e5aedf6f0e9bba25c8831",
  "head": "f68028a88216f8419b8611133afca73615d84d4e",
  "changedPaths": [
    "packages/postgres-provider/src/docgen-bill.ts",
    "packages/postgres-provider/src/docgen-open-drafts.ts",
    "packages/postgres-provider/src/docgen-time.ts",
    "packages/postgres-provider/src/line-stock-guard.ts",
    "packages/postgres-provider/src/line-stock-position-read.ts",
    "packages/postgres-provider/src/open-item-capability-executor.ts",
    "packages/postgres-provider/src/record-invoiced-read.ts",
    "test/evidence/OPEN-DRAFT-COMPANY-1.expected-red.json",
    "test/evidence/RETURN-CREDIT-1.expected-red.json",
    "test/helpers/credit-papers.ts",
    "test/helpers/credit-review.ts",
    "test/helpers/open-draft-read.ts"
  ],
  "symbols": [
    {
      "path": "packages/postgres-provider/src/docgen-bill.ts",
      "name": "executeBill"
    },
    {
      "path": "packages/postgres-provider/src/docgen-time.ts",
      "name": "executeBillTime"
    },
    {
      "path": "packages/postgres-provider/src/docgen-open-drafts.ts",
      "name": "stockBillLines"
    },
    {
      "path": "packages/postgres-provider/src/docgen-open-drafts.ts",
      "name": "suppliedNumbers"
    },
    {
      "path": "packages/postgres-provider/src/docgen-open-drafts.ts",
      "name": "creditedBillLines"
    },
    {
      "path": "packages/postgres-provider/src/docgen-open-drafts.ts",
      "name": "draftWords"
    },
    {
      "path": "packages/postgres-provider/src/docgen-open-drafts.ts",
      "name": "creditNumbers"
    },
    {
      "path": "packages/postgres-provider/src/docgen-open-drafts.ts",
      "name": "recordNumbers"
    },
    {
      "path": "packages/postgres-provider/src/line-stock-guard.ts",
      "name": "LineStockStorage"
    },
    {
      "path": "packages/postgres-provider/src/line-stock-position-read.ts",
      "name": "lineStockPositionRead"
    },
    {
      "path": "packages/postgres-provider/src/record-invoiced-read.ts",
      "name": "storedInvoiceLinks"
    },
    {
      "path": "packages/postgres-provider/src/open-item-capability-executor.ts",
      "name": "OpenItemCapabilityExecutor"
    },
    {
      "path": "test/helpers/open-draft-read.ts",
      "name": "probeOpenDraftRead"
    },
    {
      "path": "test/helpers/credit-review.ts",
      "name": "probeCreditReview"
    },
    {
      "path": "test/helpers/credit-papers.ts",
      "name": "paperRelease"
    }
  ]
}
```
