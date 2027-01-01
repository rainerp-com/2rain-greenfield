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

This corrects sums inside the existing engines. It adds no block, page or record type, so there is nothing a company could not build itself.

One thing shows less than before: a person who may read the new type of bill, but not an earlier one on the same line, no longer sees the quantities of that line as billed. They see no figure (832bd5f687).

## Pieces joined here

- CREDIT-REVIEW-COMPANY-1 (ad645a5477): the review of a credit counts only credits of the same company and invoice type, each one once.
- PAID-AMOUNT-COMPANY-1 (5cace49d32): a payment counts for a record only through its own company's line, bill, application and source.
- RECORD-INVOICED-COMPANY-1 (90d46f7107, 918e9f4d90): the margin and the links back match company, invoice type and line.
- PAYMENT-SOURCE-STATE-1 (e11f150c14): only an issued payment counts. A draft, void or removed one does not.
- OPEN-DRAFT-OLDER-1 (832bd5f687): earlier bills of a moved button still count, for people who may read them.

## Checks

The targeted PostgreSQL probe passed before and after 13 deliberate faults. Each fault triggered its own assertion. The earlier control `return-credit-nothing-beside-a-credit` follows the new exact invoice check and still removes the credit mark. All 10,775 control targets matched the joined source on this branch.

The 36 tests in `line-account`, `record-invoiced-words` and `record-names` passed, as did formatting, lint and the ten targeted TypeScript checks. The hosted end-to-end files and controls are separate evidence.

An independent read of 0efb5a028f..918e9f4d90 says ACCEPT, with no must (1 January 2027). Left for later, none of it a wrong amount: where a stored bill's type is gone from the release, the payment check stops instead of answering, and the stock account leaves out the whole record and not the one line. No test covers a type that is gone. The let-go read hides every kind of error, and looking up bills asks one query for each document type.

The control `payment-state-paid` now names all eleven cases that lose a fully used payment. `margin-company-credit` broke a second case only because that case needed a bill noted at the end of the first. The bill is now noted when it is issued. In the credit probe a hidden credit and a borrowed one each have their own sentence, so `credit-review-parent` and `payment-state-child` name their own fault again.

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
