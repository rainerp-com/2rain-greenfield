# CREDIT-AMOUNT-TYPED-1 — What a credit leaves on an invoice

Status: BUILT
CI tier: pull request

## Claims

- An invoice line of 100 with an earlier credit of 40 can take another 60. A different kind of credit with the same record ID cannot take 61.
- The invoice includes the earlier line credit once, even if some of it was applied. A different credit with that ID counts for the amount applied. Two applications of 17 and 8 count for 25. Undoing the first leaves 8.
- The company of the invoice must also own the application and the source credit. A tax assessment for the same kind and ID contributes only in the company that issued it.

## Decisions

- The posting facts exclude the current credit by type and record. The deferred check still counts all credits through its existing six-argument call.
- Combine applications by source type and record after excluding those covered in full. Keep the order of first appearance for the plan.
- The provisional migration is `0545_credit_amount_typed.sql`. The new helper is private. The grant, ledger, tax calculation and posting limits stay as they were. Review wording is separate.

## Gates and controls

In isolated PostgreSQL, the earlier routines gave 0 for the prior 40, dropped the unrelated application of 17 and included the other company’s tax of 3. With a distinct credit ID the second application of 8 still went missing.

The corrected routines rejected 61 when the line had 60 left. They rejected 60 when the invoice had 43 left and again when it had 35 left. The direct test also checked the two reversals and a void. The baseline and all ten individual mutations gave their expected outcomes in the isolated database. The prior company and tax controls now target the replacement functions.

The migration loader accepted 545 files. The 13 live-target checks, lint and focused type checks passed. The frozen evidence scan found 10,724 targets. Hosted files and build are tracked by 53137381688 and controls by 53137388913. The joined migration number and schema follow integration.

## Test it yourself

Run `test/postgres/taken-claims.test.ts`. The last case reverses the two company assignments. The test owner checks the private posting facts and actual refusal amounts, then rolls the setup back before the original stock checks. Run `test/postgres/credit-invoice-lines.test.ts` and `test/postgres/sales-tax-amounts.test.ts` for ordinary application and tax behavior.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "CREDIT-AMOUNT-TYPED-1",
  "base": "9f3bd8b3a1a1b1e137ec318678942f2c5803504d",
  "head": "88d5e0e55f578f5e35a7adc145b89fca7aaa32e1",
  "changedPaths": [
    "db/migrations/0545_credit_amount_typed.sql",
    "test/architecture/expected-red-live-target.test.ts",
    "test/evidence/CREDIT-AMOUNT-TYPED-1.expected-red.json",
    "test/evidence/CREDIT-PART-1.expected-red.json",
    "test/evidence/SALES-TAX-T3A.expected-red.json",
    "test/helpers/credit-amounts.ts",
    "test/helpers/credit-papers.ts"
  ],
  "symbols": [
    { "path": "test/helpers/credit-amounts.ts", "name": "probeCreditAmounts" },
    { "path": "test/helpers/credit-papers.ts", "name": "paperRelease" }
  ]
}
```
