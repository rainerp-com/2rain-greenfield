# CHANGE-BANK-SCOPE-1 keeps bank answers in one company

Status: BUILT
CI tier: pull request

## For the owner

Two companies can use the same reference. Matching a receipt in the
first cannot complete a check for the second. Someone limited to their
own records cannot learn the number of other receipts from this check.

## What changed

The shared move condition follows either end of a declared link. It
checks company ownership at both ends and reads no answer without a
selected company. It grants no access and makes no posting or match.
The twin test keeps an ambiguous action closed and uses a separate
record with a unique source to prove that a valid action still works.

Run the bank-match-known database file. It passed in 53141938791.
All five changes to company and visibility checks were detected in
53141942696. The combined build and review are recorded with the batch.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "CHANGE-BANK-SCOPE-1",
  "base": "600c559852930b27daffb78039e5308b093da65c",
  "head": "7e57e780d6e2669ea390ecf5e8d752db7cc1c33f",
  "changedPaths": [
    "packages/postgres-provider/src/record-facts.ts",
    "test/evidence/CHANGE-BANK-SCOPE-1.expected-red.json",
    "test/postgres/bank-match-known.test.ts"
  ],
  "symbols": [
    {
      "path": "packages/postgres-provider/src/record-facts.ts",
      "name": "bankMatchedFact"
    }
  ]
}
```
