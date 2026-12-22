# BILL-RECEIPT-RETIREMENT-1 — Block receipt reversal while any bill line still uses it

Status: Merged in [PR #319](https://github.com/rainerp-com/2rain-greenfield/pull/319) at `432d6bca4`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49543051595).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49525653713

## Claims

The stock service refuses a receipt reversal while a bill still consumes any portion of the original receipt, even when the split is worth zero cents. It asks the operator to void the linked bills first.

## Decisions

BILL-CLAIM amendment 19 puts a refusal trigger on retirement. The existing stock writer locks the original entitlements before it creates the mirror. The trigger checks the original movement in that company, environment and tenant. Only an exact undo releases a line.

## Slices

The [stock test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49521017993/job/152461856137) submitted a genuine mirror with a staged 0.001 unit charge. No movement, accounting outcome, journal, settlement or retirement survived. The retry without the fixture brought both balances and the difference to zero. The [signed-in test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49521017993/job/152461856398) separately probed the retirement row until the final staged line was voided.

## Controls

Band A. [Eight controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49521027970) cover live quantity, original identity, refusal, other bills, other lines, exact release and the existing writer lock. Astra caught a mutant that fired before any void. The replacement requires an actual void on that movement.

## Gates

Astra accepted `8ad050498`. Tenant recovery classifications came from the corrected history branch. Both new tables failed classification individually when removed. Focused evidence ran at `a5ec43b00`. The sole subsequent change was the tenant manifest. All 14 local checks, 13 live target checks and both PostgreSQL files passed. [Both snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49516469035) were regenerated. Only the database snapshot changed.

## Test it yourself

Run `node --import tsx --test test/postgres/bill-receipt-retirement.test.ts`.

## Filed

Both bill fixtures roll back. The direct retirement probe uses receipt IDs in place of a mirror. No live bill, staff void or race with an enabled bill writer has been demonstrated. Issue must take the same locks before reading receipt balances.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-RECEIPT-RETIREMENT-1","base":"bf805acd2d1b23d74f0d932820d73e61b718eb1b","head":"8ad050498bedee254b63f105d1982ad58d135c84","changedPaths":["db/migrations/0175_bill_receipt_retirement.sql","db/schema.snapshot.json","packages/postgres-provider/src/inventory-posting-service.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/BILL-RECEIPT-RETIREMENT-1.expected-red.json","test/helpers/receipt-history.ts","test/helpers/stage-receipt-bill.ts","test/postgres/bill-receipt-retirement.test.ts"],"symbols":[{"path":"test/helpers/stage-receipt-bill.ts","name":"withStagedBill"},{"path":"test/helpers/receipt-history.ts","name":"checkReceiptHistory"}]}
```
