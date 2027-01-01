# PAID-AMOUNT-COMPANY-1 — Which payment counts for the job

Status: BUILT
CI tier: pull request

## Claims

- A payment can have the same ID as its bill. Both the application and the payment must still stand in the company that issued the bill. An application without a payment cannot settle the job.
- The bill and its lines belong to a single type and company. An active supply that could belong to either a bill or a credit cannot prove payment. A job’s removed source lines still lead to their history.
- On a shared bill, the lines of other records come first. A line from another company cannot increase the amount left for this job.

## Decisions

Use the existing supply reader to match the header and line together. Keep each bill type separate when comparing lines and payments. A credit used elsewhere only reduces a bill’s own lines when it names that type and that invoice. Keep the existing locks, access checks, rules for tax and ordinary payment without lines. No grants, migrations, account postings or new settings.

## Controls

Seven controls cover the source job line, application, payment company, archived payment, supply, bill line and ambiguous document. All 17 earlier controls on these two readers still match without edits. The local manifest check found 10,749 targets. Formatting, lint and the six targeted TypeScript checks passed. The PostgreSQL cases and mutations run separately on CI.

## Test it yourself

Run `test/postgres/paid-amount-credits.test.ts`. Its last case uses a bill and receipt with the same ID. It moves each link separately and restores it after the read. A payment of 100 followed by a credit of 75 leaves 25 of an asked 50 unpaid. The final probe puts the same header and line IDs on a second document type and checks that the move stops.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "PAID-AMOUNT-COMPANY-1",
  "base": "ad645a5477dbe42bc156714550299420f0324344",
  "head": "5cace49d322e09b7fb7e76251c4c793dbfed8de2",
  "changedPaths": [
    "packages/postgres-provider/src/bills-paid-fact.ts",
    "packages/postgres-provider/src/paid-amount-fact.ts",
    "test/evidence/PAID-AMOUNT-COMPANY-1.expected-red.json",
    "test/helpers/going-out-world.ts",
    "test/helpers/paid-amount-credits.ts",
    "test/helpers/paid-history.ts",
    "test/postgres/paid-amount-credits.test.ts"
  ],
  "symbols": [
    {
      "path": "packages/postgres-provider/src/bills-paid-fact.ts",
      "name": "readPaid"
    },
    {
      "path": "packages/postgres-provider/src/paid-amount-fact.ts",
      "name": "paidAmountAnswer"
    },
    {
      "path": "test/helpers/paid-history.ts",
      "name": "checkPaidHistory"
    }
  ]
}
```
