# HELD-WORTH-COMPANY-1 — What can still be held

A company can use the existing held money and line billing blocks on its own kinds of work. Its deposit limit depends on the price of its work and how much has already been paid towards it.

Status: BUILT
CI tier: pull request

## What changed

- Both review and confirmation pass the company from the stored draft and the type of the hold. The links, work, lines, deposits and uses of payments must belong to that company.
- A previous payment counts against the price when it has the right type and was used on this work’s bill. Two kinds of payment can have the same record ID.
- A bill and line must match an actual pair of records in one company. Where the stored pair could name two types of bill, holding money stops with a reason. A decision to leave work unbilled has to name this bill, its company and its type. The amount of a waived line follows both the type and ID of the source.
- The ordinary read restrictions, price rules, transaction lock and ledger entries stay in place. No new setting, grant or migration.

## Evidence

The PostgreSQL deposit proof makes another company’s copies of a job, a priced line and an active deposit. It places an application in another company and gives an extra and the original work the same line ID. A waiver on another type of paper or in another company must leave the price intact. The changes to fixture records roll back.

Each of the six new controls changes one condition. The earlier waived-work control now also checks the separate type collision. The two call sites came from HOLD-COMPANY-1 at `dc37859ec7`. After an independent reader found a repeated local variable name, the module loaded and TypeScript reported no errors in the calculation, either call site or the deposit test. The PostgreSQL and control runs remain separate evidence.

## Test it yourself

In a test checkout prepared for PostgreSQL, run `node --import tsx --test test/postgres/money-asks-deposit.test.ts`. A deposit of 1,800 against work of 10,000 leaves 8,200 available in that company even when another company has the same record IDs.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "HELD-WORTH-COMPANY-1",
  "base": "26fc7a5d24b45bae1eabc2a5a156add43d45582f",
  "head": "06199aa0e49c79f6fba258d5eb4d8b3d4c0031ea",
  "changedPaths": [
    "packages/postgres-provider/src/held-worth.ts",
    "packages/postgres-provider/src/open-item-capability-executor.ts",
    "test/evidence/HELD-WORTH-COMPANY-1.expected-red.json",
    "test/evidence/MONEY-ASKS-1.expected-red.json",
    "test/postgres/money-asks-deposit.test.ts"
  ],
  "symbols": [
    { "path": "packages/postgres-provider/src/held-worth.ts", "name": "heldWorth" },
    { "path": "packages/postgres-provider/src/held-worth.ts", "name": "heldWorthPlan" }
  ]
}
```
