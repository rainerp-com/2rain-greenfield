# SERVICE-END-COMPANY-1 — Keep the return and the bill with their company

Status: BUILT. Independent read accepted at 102dc78a99.
CI tier: pull request

## Claims

1. A return ends the right charge. The company and type travel with every record number, including a line under its own header.
2. A booking still out can delay the bill only for its own company and record type. All units in that scope must be back.
3. A supplied line reveals its source only for its actual bill, line and company. A different type of paper carrying the same numbers reveals nothing.
## Decisions

The existing booking and billing readers take paired owner, type and company arrays in migration 0513 here, 0539 at the join.
The outstanding-bill and credit rules travel with BILLED-STANDS-COMPANY-1. No new access or automatic accounting.
## Controls

The company and type controls in SERVICE-END-COMPANY-1 each remove one boundary from claims 1 and 2.
The existing sb-several-units still catches one unit left out. The bill-type control offers a credit with identical IDs for claim 3.

## Gates

The build, type checks and both billed-stands and time-price-lost passed in run 53127722867.
Run 53127726124 caught the deliberate bill-type error. The full run belongs to the join.

## Test it yourself

Book two units for the same job. Return just one. The charge stays open until the second is back.
Another company returning a unit with the same number must make no difference.
In a test database run stage-bills-rent.test.ts and billed-stands.test.ts for the repeated numbers.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "SERVICE-END-COMPANY-1",
  "base": "81e59bc16769726f8c0c0aff637e62b3e4f93351",
  "head": "102dc78a99c4baadb4a389884338b89b083dd43c",
  "changedPaths": [
    "db/migrations/0513_service_end_company.sql",
    "db/schema.snapshot.json",
    "packages/postgres-provider/src/bill-rules-read.ts",
    "packages/postgres-provider/src/billed-stands.ts",
    "packages/postgres-provider/src/billing-quote.ts",
    "packages/postgres-provider/src/docgen-bill.ts",
    "packages/postgres-provider/src/docgen-invoiced-guard.ts",
    "packages/postgres-provider/src/docgen-open-drafts.ts",
    "packages/postgres-provider/src/held-in-part.ts",
    "packages/postgres-provider/src/line-put-back.ts",
    "packages/postgres-provider/src/module-runtime-interpreter.ts",
    "packages/postgres-provider/src/open-item-capability-executor.ts",
    "packages/postgres-provider/src/open-item-voids.ts",
    "packages/postgres-provider/src/press-steps.ts",
    "packages/postgres-provider/src/service-end.ts",
    "packages/postgres-provider/src/unbilled-lines-read.ts",
    "test/architecture/expected-red-live-target.test.ts",
    "test/evidence/BATCH-279.expected-red.json",
    "test/evidence/BILLED-STANDS-COMPANY-1.expected-red.json",
    "test/evidence/SERVICE-END-COMPANY-1.expected-red.json",
    "test/evidence/STAGE-BILLS-1.expected-red.json",
    "test/helpers/billed-stands-world.ts",
    "test/helpers/billing-twins.ts",
    "test/postgres/batch-279-total-holds-lines.test.ts",
    "test/postgres/billed-stands.test.ts",
    "test/postgres/stage-bills-rent.test.ts",
    "test/postgres/stage-bills-shop.test.ts",
    "test/postgres/time-price-lost.test.ts",
    "test/postgres/workflow-papers.test.ts"
  ],
  "symbols": [
    {
      "path": "packages/postgres-provider/src/service-end.ts",
      "name": "thingsBack"
    },
    {
      "path": "packages/postgres-provider/src/unbilled-lines-read.ts",
      "name": "unbilledLinesRead"
    }
  ]
}
```
