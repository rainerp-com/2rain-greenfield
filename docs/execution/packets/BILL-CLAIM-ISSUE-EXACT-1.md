# BILL-CLAIM-ISSUE-EXACT-1 — Clear a matched receipt through approved bill issue

Status: Merged in [PR #329](https://github.com/rainerp-com/2rain-greenfield/pull/329) at `3222d12b1`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49844344377).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49836876197

## Claims

Two lines for CAD 8 and CAD 12 consume CAD 20 of receipt credit once. The approved issue records one claim, two settlements, the payable and its journal. Repeating the confirmation and attempting a stale bill leave totals unchanged. The issuer checks supplier, order, unit, price, saved amount and currency.

## Decisions

Only exact untaxed stock bills are covered. The test changes order data after preview and observes the refusal before execution. It proves rollback of a private helper. A forced failure after allocation on the approved path, concurrent confirmations, void and supplier settlement remain separate proofs. This integrated range includes the companion review and Builder changes and the regenerated control inventory. Both [schema outputs](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49815326940) were compared. Only the database snapshot changed.

## Slices

[Implementation at `da06137bb`](https://github.com/rainerp-com/2rain-greenfield/commit/da06137bb9904ea8a3e9cbcad99e8e80671e7696). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49815354442/job/153483218007).

## Controls

[Nine controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49815387096) cover exact quantity, line share, supplier, claim digest, hidden details, amount, price, order currency and the ordinary expense refusal.

## Gates

All 14 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49835694593) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49836876197) checks the integrated tree at `640d8d98e`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts` on the combined checkout with the test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-CLAIM-ISSUE-EXACT-1","base":"46b45ec0153124f78c941ae0dc80ba173c88fb39","head":"da06137bb9904ea8a3e9cbcad99e8e80671e7696","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/staff-refund-screen.ts","apps/web/src/surface-runtime.ts","db/migrations/0181_bill_issue_exact.sql","db/schema.snapshot.json","packages/customization/src/customer-credit-refund.ts","packages/customization/src/index.ts","packages/postgres-provider/src/open-item-capability-executor.ts","packages/postgres-provider/src/staff-refund-draft.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/BILL-CLAIM-ISSUE-EXACT-1.expected-red.json","test/evidence/BUILDER-AI-REVIEW-1.expected-red.json","test/evidence/BUILDER-STAFF-ASSIGN-1.expected-red.json","test/evidence/BUILDER-STOCK-BILL-REVIEW-1.expected-red.json","test/helpers/staff-stored-charge.ts","test/postgres/staff-guided-refund-review.test.ts","test/postgres/staff-published-assignment.test.ts","test/postgres/staff-receipt-payable.test.ts","test/postgres/staff-refund-draft.test.ts","test/postgres/staff-stored-charge.test.ts"],"symbols":[]}
```
