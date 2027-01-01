# PAYMENT-SOURCE-STATE-1 — Which payments are still good

Status: BUILT
CI tier: pull request

## Claims

- When a payment has been used in full, its use still counts. A payment used in part can still fund a deposit before a job has a bill. A draft or voided source counts for neither.
- A supplied line must have one matching parent link. A different relation with the same ID is ignored when it starts from another line type or points to another document type. Two exact matches stop the read.

## Decisions

Use the issued states of the source in the actual application binding. Ordinary applications and the application that funds a deposit on issue both carry the full state map of their source. The compiler checks five distinct states on that type’s own machine. Open, partly settled and settled are the three issued states. The amount still comes from the active application. This changes no postings, balances, permissions or stored history.

## Controls

Seven controls cover the two ends and uniqueness of the parent relation, a draft, a void, a settled payment and a partly used payment. The runtime database probe passed for the supplied lines. Formatting, lint and the four targeted type checks passed. The ordinary application and deposit probes run on CI.

## Test it yourself

Run `test/postgres/taken-claims.test.ts` for the competing links. In `test/postgres/paid-amount-credits.test.ts` a payment and bill share one ID. After the application the receipt is settled. The test temporarily sets that payment to draft and then void, keeping the application in place. A separate job with no bill holds 50 of a receipt for 100. The job stops while the source is void and passes again when the original state is restored.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "PAYMENT-SOURCE-STATE-1",
  "base": "90d46f710781ba990ddde2ece6f657ef0d532ae5",
  "head": "e11f150c14a69bd32592e0e409575ad648e1d5f2",
  "changedPaths": [
    "packages/postgres-provider/src/bills-paid-fact.ts",
    "packages/postgres-provider/src/docgen-open-drafts.ts",
    "test/evidence/PAYMENT-SOURCE-STATE-1.expected-red.json",
    "test/helpers/credit-review.ts",
    "test/helpers/paid-history.ts"
  ],
  "symbols": [
    {
      "path": "packages/postgres-provider/src/bills-paid-fact.ts",
      "name": "readPaid"
    },
    {
      "path": "packages/postgres-provider/src/docgen-open-drafts.ts",
      "name": "suppliedBills"
    },
    {
      "path": "test/helpers/credit-review.ts",
      "name": "probeCreditReview"
    },
    {
      "path": "test/helpers/paid-history.ts",
      "name": "checkPaidHistory"
    }
  ]
}
```
