# BILLED-STANDS-COMPANY-1 — A job keeps the bills of its own company

Bill a job for 50.00 and credit 20.00. The job still has 30.00 outstanding.
Even if a second company has matching job, bill and credit numbers and IDs, its credit cannot clear that balance.
The first company’s bill cannot stop the second company cancelling its own job.
The same ID on a different type of paper cannot settle the job either.

Status: BUILT, independent read accepted at 466ef3b842, hosted evidence pending
CI tier: pull request

## Claims

1. The bill and credit checks use both the header’s and the line’s company. A claim must belong to that company too.
2. The rules for a total, the work it covers and the amount still to bill read the owned records of the selected company. Shared types keep their existing scope.
3. A supply names one company, header and line. Undo checks that combination against every bill type and against the type the step says it made. If two match, it stops before naming either or planning any removal.
4. A credit reduces only its declared invoice type and original header. A bill with no unique match still holds the work. No number is disclosed for it.
5. The typed source of an agreed price follows it through marks, Issue, ordering shares and reading the amount left. The confirmation includes that type.

The repair follows main at 0ec2b008cc. This is a Critical money change. It uses the existing billing, credit and stage blocks with the company already selected for the operation. No grant, role, database function, tax treatment or trade-specific rule changes.
The booking check keeps each owner’s type and ID ready for the separate change to the booking function. That function still accepts only IDs here.

## Proof

The existing partial-credit case in `billed-stands.test.ts` copies the same six record IDs into a second company in an isolated transaction. Under the runtime roles it checks both companies and the balance. The copies roll back. Crediting the remaining 30.00 then permits cancellation.

- `bst-company-credit-header` removes the company test on the credit header. The outstanding amount must still be 30.00.
- `bst-company-credit-line` removes it on the credit line. The same amount check must catch this too.
- `bst-company-claim` drops the company test on the claim. The other job must have no bill from the first.
- `bst-type-line-parent` lets a credit line hide the exact invoice line with the same ID on a different header.
- `bst-type-draft-pair` chooses a table where two drafts have the same IDs. The receipt reader must stop first.
- `bst-type-credit-subset` hides a second type outside the credit’s selection. The whole header is checked again after waiting for the customer.
- `bst-type-agreed-source` treats a covered part as an extra because its ID is the same. The repair shop checks both answers.
- `b279-covered-line-is-lowered` still takes the guard off a covered line. The target now supplies the type as well.

The first standalone controls lacked bookkeeping actions. The affected tests now load the same company design as the file runner. No assertion was removed.
The patch and shared file checks passed, 10,413 control targets matched, and both record name checks passed. Formatting and lint ran outside the interpreter. The record check matched 19 paths and five symbols, with the existing duplicate BILLING-RULES-REDO-1 in the ledger.
Hosted run 53123524743 covers files and build at 231fde5e55. Run 53123528771 covers its controls. Run 53123876400 adds the partial credit control at 466ef3b842. Results were still pending when this record was saved.

## Test it yourself

Issue a 50.00 bill from a job and credit 20.00. Cancel should name the bill and leave the job open. Credit the other 30.00 and try again.
To check the two-company case in a test checkout with PostgreSQL prepared, run `node --import tsx --test test/postgres/billed-stands.test.ts`.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "BILLED-STANDS-COMPANY-1",
  "base": "0ec2b008cc964834e4398f079f76d2109083dd6c",
  "head": "466ef3b8420aaa5673b3f5607018a2ebf3ba8bc9",
  "changedPaths": [
    "packages/postgres-provider/src/bill-rules-read.ts",
    "packages/postgres-provider/src/billed-stands.ts",
    "packages/postgres-provider/src/docgen-bill.ts",
    "packages/postgres-provider/src/docgen-invoiced-guard.ts",
    "packages/postgres-provider/src/docgen-open-drafts.ts",
    "packages/postgres-provider/src/held-in-part.ts",
    "packages/postgres-provider/src/line-put-back.ts",
    "packages/postgres-provider/src/module-runtime-interpreter.ts",
    "packages/postgres-provider/src/open-item-capability-executor.ts",
    "packages/postgres-provider/src/open-item-voids.ts",
    "packages/postgres-provider/src/press-steps.ts",
    "packages/postgres-provider/src/unbilled-lines-read.ts",
    "test/evidence/BATCH-279.expected-red.json",
    "test/evidence/BILLED-STANDS-COMPANY-1.expected-red.json",
    "test/helpers/billed-stands-world.ts",
    "test/helpers/billing-twins.ts",
    "test/postgres/batch-279-total-holds-lines.test.ts",
    "test/postgres/billed-stands.test.ts",
    "test/postgres/stage-bills-shop.test.ts"
  ],
  "symbols": [
    { "path": "packages/postgres-provider/src/billed-stands.ts", "name": "whatStandsOf" },
    { "path": "packages/postgres-provider/src/bill-rules-read.ts", "name": "requireOneTotal" },
    { "path": "packages/postgres-provider/src/docgen-open-drafts.ts", "name": "suppliedBills" },
    { "path": "packages/postgres-provider/src/press-steps.ts", "name": "billsOfReceipt" },
    { "path": "packages/postgres-provider/src/bill-rules-read.ts", "name": "coveredSources" }
  ]
}
```
