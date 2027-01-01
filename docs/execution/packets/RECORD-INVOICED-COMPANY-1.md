# RECORD-INVOICED-COMPANY-1 — Which bill belongs in the margin

Status: BUILT
CI tier: pull request

## Claims

- The margin counts a line only on its own invoice, in its company. A credit names that same invoice before its line reduces the amount. The reference to a job on a bill line and on a credit line is kept separately.
- Two invoice types can use the same ID. Each still names its own job on the bill, and its own bill on the job. If both the header and the line match two types, the margin is withheld and no source is named.
- The view of voided bills uses the same type and company when it shows which amounts were left off the next bill.

## Decisions

Use the existing supply reader to identify the paper from both IDs. Keep the ordinary permission checks and ask for the actual credit header. Each amount still comes through the reader’s own query. The source list still limits the number shown, checks access before reading a record and counts any remaining records. This changes no stored business data or grants.

## Controls

Six controls cover both directions of company and type matching, the credit parent and the refusal to choose a paper. All twelve earlier targets remain unchanged. The local manifest check found 10,755 targets. Twenty-two focused unit and record-name checks passed, as did lint and the five targeted type checks. The PostgreSQL cases and mutations run separately on CI.

## Test it yourself

Use `test/postgres/record-invoiced.test.ts` to move one of two supplies to a different company while the other stays on the bill. Use `test/postgres/sections-job-credits.test.ts` for two real invoice types, an unrelated credit and a pair of identical IDs. The probes restore the papers after each read. Check the view of voided shares with `test/postgres/money-asks-let-go-parts.test.ts`.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "RECORD-INVOICED-COMPANY-1",
  "base": "5cace49d322e09b7fb7e76251c4c793dbfed8de2",
  "head": "90d46f710781ba990ddde2ece6f657ef0d532ae5",
  "changedPaths": [
    "packages/postgres-provider/src/open-item-voids.ts",
    "packages/postgres-provider/src/record-invoiced-read.ts",
    "test/evidence/RECORD-INVOICED-COMPANY-1.expected-red.json",
    "test/helpers/margin-papers.ts",
    "test/postgres/record-invoiced.test.ts",
    "test/postgres/sections-job-credits.test.ts"
  ],
  "symbols": [
    {
      "path": "packages/postgres-provider/src/record-invoiced-read.ts",
      "name": "storedInvoiceLinks"
    },
    {
      "path": "packages/postgres-provider/src/record-invoiced-read.ts",
      "name": "recordInvoicedRead"
    },
    {
      "path": "packages/postgres-provider/src/record-invoiced-read.ts",
      "name": "raisedFromRead"
    },
    {
      "path": "test/helpers/margin-papers.ts",
      "name": "marginTwins"
    }
  ]
}
```
