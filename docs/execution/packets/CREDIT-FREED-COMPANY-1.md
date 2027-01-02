# CREDIT-FREED-COMPANY-1 — Which company can bill the work again

Status: BUILT
CI tier: pull request

## Claims

- A credit of 60 on a bill of 100 cannot release the work because another company credited 40 against a line with the same ID.
- The credit’s own company, invoice and line determine which work can be billed again. A void checks the replacement drafts in that company and restores only its own lines. An archived line cannot hide a live replacement on another type of bill.
- Issuing a bill and voiding it also keep the quantity claims in their own company. A payment without lines can share an ID with an invoice without releasing anything on it.
- Two types of credit can have the same ID. When one has already credited half a unit, the other may credit only the remaining half. A void of the second credit must keep the first half credited.

## Decisions

- Read the type and invoice link from the operation’s release. For writes, require exactly one live source in that type. Stop on two possible owners.
- Match a supplied line to the actual parent in that company. If two types have the same pair, stop. Keep the existing lock order and the requirement for a confirmation consumed in this transaction.
- The provisional migration is `0542_credit_freed_company.sql`. Public signatures and grants stay the same. The new helpers are private. No books rule, permission, route or ownership of a stored record changes.

## Gates and controls

The migration loader accepted 542 files. All 13 live-target checks passed. The frozen manifest verified 10,699 targets. The direct proof and its helper passed targeted diagnostics and lint. An isolated PostgreSQL check with the relevant prior functions and columns exercised both directions. All 15 deliberate changes failed at their named assertions.

The first hosted build and three files passed in 53135511429. The hours and shares check in 53135514799 needed the standalone bookkeeping setup that the PostgreSQL suite supplies. Its import now comes first. The final hosted checks and combined schema replay are separate evidence.

Fifteen controls cover matching the paper pair, a receipt without lines, earlier quantities and amounts across credit types, ambiguous ownership, replacement drafts, archived namesakes, releasing a quantity claim and restoring the original bill. Eight earlier controls now target the replaced bodies. Their assertions are unchanged.

## Test it yourself

Run `test/postgres/taken-claims.test.ts`. Its last case swaps the companies and checks both the released work and what still stands. Setup supplies a small catalog and consumed grants. The public operations use the runtime role. An owner read checks the internal figures used for posting. The paper changes roll back. Run `test/postgres/credit-frees.test.ts` and `test/postgres/bill-taken-credits.test.ts` for the ordinary confirmed paths.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "CREDIT-FREED-COMPANY-1",
  "base": "b3a3dd7ab768141b51e03bf4d8325c063c4a4391",
  "head": "0cabe225cffb66c2fa1bef1f4440a1fef7d0a134",
  "changedPaths": [
    "db/migrations/0542_credit_freed_company.sql",
    "test/architecture/expected-red-live-target.test.ts",
    "test/evidence/BILL-TAKEN-1.expected-red.json",
    "test/evidence/CREDIT-FREED-COMPANY-1.expected-red.json",
    "test/evidence/CREDIT-FREES-1.expected-red.json",
    "test/evidence/MONEY-ASKS-1.expected-red.json",
    "test/helpers/credit-papers.ts",
    "test/postgres/credit-frees-work.test.ts",
    "test/postgres/taken-claims.test.ts"
  ],
  "symbols": [
    { "path": "test/helpers/credit-papers.ts", "name": "paperRelease" },
    { "path": "test/helpers/credit-papers.ts", "name": "probeCreditCompany" }
  ]
}
```
