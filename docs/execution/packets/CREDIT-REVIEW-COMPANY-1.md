# CREDIT-REVIEW-COMPANY-1 — Which credits the review names

Status: BUILT
CI tier: pull request

## Claims

- A draft does not hide an earlier credit under the same record ID in a different type. Someone who cannot read that earlier credit still sees only the count.
- A credit of an invoice line belongs to the bill named by that credit, in its company. A second company’s lines cannot alter the amount or mark a local bill as taxed.
- Two applications of one credit count together. An application of a credit already counted in full adds nothing. Two credits with the same printed number keep separate amounts.
- The button checks the supplied header and line in their company. If that pair fits more than one type, it stops before offering an automatic correction.

## Decisions

Use the same typed line and application reads in the review and before the books start. Keep the normal permission checks before naming a credit or showing an amount. This changes no stored postings, tax calculation, release, grant or company setting.

## Controls

The disposable database probe passed with the runtime login. Thirteen changes to the reads each failed their named assertion. A fourteenth control checks the ordinary review before the books start. Four earlier controls follow the same credit on its typed paper. Eight focused unit and architecture checks passed.

## Test it yourself

Run `test/postgres/taken-claims.test.ts` for the two companies, paired IDs, equal printed numbers, archived uses and ambiguous supply. Run `test/postgres/credit-invoice-typed.test.ts` for the ordinary review, including a person who loses permission to see the earlier credit.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "CREDIT-REVIEW-COMPANY-1",
  "base": "0efb5a028f82a50d2957edd96dfdd0a9750089db",
  "head": "ad645a5477dbe42bc156714550299420f0324344",
  "changedPaths": [
    "packages/postgres-provider/src/billing-corrected.ts",
    "packages/postgres-provider/src/billing-credited.ts",
    "packages/postgres-provider/src/open-item-capability-executor.ts",
    "test/evidence/BATCH-268.expected-red.json",
    "test/evidence/CREDIT-AHEAD-1.expected-red.json",
    "test/evidence/CREDIT-REVIEW-COMPANY-1.expected-red.json",
    "test/evidence/HIRE-CORRECT-1.expected-red.json",
    "test/helpers/credit-amounts.ts",
    "test/helpers/credit-papers.ts",
    "test/helpers/credit-review.ts",
    "test/helpers/staff-credit-lines.ts",
    "test/helpers/staff-priced-receipt.ts",
    "test/postgres/credit-invoice-typed.test.ts",
    "test/unit/hire-correct-one-sum.test.ts"
  ],
  "symbols": [
    {
      "path": "packages/postgres-provider/src/billing-credited.ts",
      "name": "creditsBeforeBooks"
    },
    {
      "path": "packages/postgres-provider/src/billing-credited.ts",
      "name": "creditsFromButton"
    },
    {
      "path": "test/helpers/credit-review.ts",
      "name": "probeCreditReview"
    }
  ]
}
```
