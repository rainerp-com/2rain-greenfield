# BUILDER-STOCK-BILL-REVIEW-1 — Verify that a configured receipt cannot be expensed again

Status: Merged in [PR #318](https://github.com/rainerp-com/2rain-greenfield/pull/318) at `e3ba15bca`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49520189350).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49493320990

## Claims

A signed-in staff member with issue permission could enter the exact amount of a posted receipt on a separately configured payable but could not obtain an expense confirmation.

## Decisions

Compile and replay the same structured declaration as the unit test. Grant the ordinary staff issue permission in a separate fixture. Preserve the existing draft-only test and its excluded permissions.

## Slices

The [staff test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49492152074/job/152361346387) received five units at CAD 4 and verified a CAD 20 clearing credit. The issue review rejected the expense role by name. The observed bill columns, movement ID and journal lines stayed unchanged.

## Controls

Band A. [Removing the stock binding](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49492159601/job/152361469950) breaks the named refusal.

## Gates

Astra accepted `f05310042`. The focused compiler case, fixture build, 14 local checks and both stored charge tests passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stored-charge.test.ts`.

## Filed

A fixture installs the payable. The signed-in builder still needs a choice to declare it. The exercised operation is a review, with no issue, claim, payment or reversal.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STOCK-BILL-REVIEW-1","base":"921426eaf1a3ed9963b533889b9b0faaa41f4b62","head":"f05310042c2fd479192f316bd4988ce9b459adb4","changedPaths":["test/evidence/BUILDER-STOCK-BILL-REVIEW-1.expected-red.json","test/helpers/builder-incoming-match.ts","test/helpers/staff-stored-charge.ts","test/postgres/staff-stored-charge.test.ts","test/unit/document-match-customize.test.ts"],"symbols":[{"path":"test/helpers/builder-incoming-match.ts","name":"stockBillSetup"},{"path":"test/helpers/staff-stored-charge.ts","name":"stockBillInitial"}]}
```
