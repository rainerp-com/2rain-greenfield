# BILL-STAFF-COST-1 — Show receipt cost on a refused stock expense

Status: Merged in [PR #325](https://github.com/rainerp-com/2rain-greenfield/pull/325) at `3527a3fb3`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49722950834).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49689793844

## Claims

When a staff member asks to issue an expense against received stock, the original refusal stands. An exact set of saved lines can show the receipt cost and line count without offering confirmation.

## Decisions

Run a separate read after the expense preview rolled back. Lock the release and policy epoch. Check legal entity access, excluded roles and the operation. Require unfiltered visibility through the released readback query and line and receipt reads. Lock the draft and check the current stored splits. Return no account, movement or remaining balance. A record GET never runs the cost query. Check the consumed document grant behind each receipt movement against the current receipt fields, including quantity, unit price and amount. Live or unstated policy narrowing withholds the cost even for a visible header.

## Slices

In the [signed-in test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49666923433/job/152980509349) the issue action showed CAD 20 for two saved lines. Swapping their amounts withheld the cost. No new journal, claim or bill issue appeared. Test setup supplied staff permissions.

## Controls

Band A. [Twenty-one controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49666929747) cover live query narrowing, excluded roles, filtered reads, the policy lock, release generation, the original receipt grant, cost field visibility, allowed result fields, the visible amount and absence of a confirmation form.

## Gates

Astra accepted `a3d87df7f`. The [snapshot run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49664851399) changed only the three scoped routines and their privileges. All 14 local checks, three hosted PostgreSQL cases, twenty-one controls and the full branch matrix passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts`.

## Filed

The record checker reads top-level declarations. The frozen [prepareIssueReview method](https://github.com/rainerp-com/2rain-greenfield/blob/a3d87df7f43599c75ec03963d2f32d4454010922/packages/postgres-provider/src/open-item-capability-executor.ts#L1231) belongs to OpenItemCapabilityExecutor. The symbol entry identifies that class.

This explains the cost on a refused issue. It can neither establish approval nor settle the bill. The posting transaction must independently verify the supplier and order, bind the confirmation to the actual journal, clear the original credit once and support exact reversal.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-STAFF-COST-1","base":"f27c73327b94738e609556d3a7c488cd219205f4","head":"a3d87df7f43599c75ec03963d2f32d4454010922","changedPaths":["apps/api/src/pilot-composition-root.ts","apps/api/src/staff-main.ts","apps/web/src/gateway-error-codes.ts","apps/web/src/surface-runtime.ts","db/migrations/0178_staff_receipt_cost.sql","db/schema.snapshot.json","packages/postgres-provider/src/capability-operation-executor-factory.ts","packages/postgres-provider/src/open-item-capability-executor.ts","packages/postgres-provider/src/serving-gateways.ts","packages/runtime/src/semantic-operation-gateway.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/BILL-STAFF-COST-1.expected-red.json","test/helpers/staff-browser-fixture.ts","test/postgres/staff-receipt-payable.test.ts"],"symbols":[{"path":"packages/runtime/src/semantic-operation-gateway.ts","name":"ReceiptCostRefusal"},{"path":"packages/postgres-provider/src/open-item-capability-executor.ts","name":"OpenItemCapabilityExecutor"}]}
```
