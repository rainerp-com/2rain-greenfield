# CHANGE-MONEY-WORDS-1 explains what a proposed ending must keep

Status: CODE FINAL (local checks, separate review and CI pending)
CI tier: pull request

The existing Customize page **End or change this** now answers two questions for each part that affects money. It uses the shared change inventory and the form that stands after earlier changes and upgrade answers. It adds no page, block, route or command. No Critical paths changed.

## What the owner can check

1. **What must stay** names the records, amounts or links to preserve and how to correct them. A posting rule without a reverse step says so.
2. **What to check** lists the separate kinds of work to look for. A payment or credit can still be applied when both balances are zero.
3. The page says it does not count that work. It reads no financial data and supplies no count, total or decision about whether an ending can proceed.

## Scope and evidence

- The screen escapes the text beside its own part. Ordinary parts carry no financial advice. The buttons, submitted draft, approval text, private counters, sign-in and release checks are unchanged.
- Six focused unit tests passed. They cover the inventory, existing controls, a rule with and without a reverse step, a mixed set on a made-up type, and a guard that changes after an upgrade.
- Focused TypeScript and declaration diagnostics, ESLint, Prettier and the whitespace check passed. No database, browser session or activation was needed.
- The packet check found only the pre-existing duplicate BILLING-RULES-REDO-1 in the ledger at this base (lines 637 and 652). The joining branch already has one row for that packet.

## Test it yourself

Run `node --import tsx --test --test-name-pattern="live change page" test/unit/live-with.test.ts`. Expect three passes. The tests read the rendered page and check the instruction for the active guard, the two separate checks for payments and balances, and the absence of a promised reversal where there is no reverse step.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "CHANGE-MONEY-WORDS-1",
  "base": "61c57e0a23344b33128dbef24dfae6e2c72010a2",
  "head": "d25efbf653d337745c6838173562f7629376f709",
  "changedPaths": [
    "apps/web/src/customize-live-change.ts",
    "packages/customization/src/live-change-shown.ts",
    "packages/customization/src/live-money.ts",
    "test/unit/live-with.test.ts"
  ],
  "symbols": [
    {"path": "apps/web/src/customize-live-change.ts", "name": "liveChangePage"},
    {"path": "packages/customization/src/live-change-shown.ts", "name": "liveChangeShown"},
    {"path": "packages/customization/src/live-money.ts", "name": "moneyReviewWords"}
  ]
}
```
