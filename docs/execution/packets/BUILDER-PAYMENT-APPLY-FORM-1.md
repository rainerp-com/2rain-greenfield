# BUILDER-PAYMENT-APPLY-FORM-1 — Confirm an application against a selected bill or invoice

Status: Merged in [PR #341](https://github.com/rainerp-com/2rain-greenfield/pull/341) at `32f0ef154`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50208771039).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50166505254

## Claims

The operator reviews a bounded amount for one open document. The published payment operation and the current signed-in company govern the request. The service still removes applications.

## Decisions

Keep role selection separate from access grants. Require existing authorization and approval for a payment application.

## Slices

[Implementation at `aeefc2fa4`](https://github.com/rainerp-com/2rain-greenfield/commit/aeefc2fa462201e8a3aad1d9d972c48ac74e26b4). The following focused jobs passed for [test/postgres/staff-supplier-settlement.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50153544407/job/154657431236) and [test/postgres/staff-stock-cycle.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50153544407/job/154657431193) and [test/postgres/staff-receipt-payable.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50153544407/job/154657431164) and [test/postgres/staff-return-refund.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50153544407/job/154657431234) and [test/postgres/staff-stock-planning.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157885094/job/154672718363) and [test/unit/open-item-issue-apply.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50153555890/job/154657540139).

## Controls

The purchase, sale and return use the same signed form. A lost readback after a partial application directs the operator to check the record. Replaying the same signed line leaves one application and CAD 20.13 due. The original PostgreSQL run failed when stock planning exceeded 18 minutes. Its other four jobs passed. Both planning tests passed in a separate run on the same commit with the longer limit used by the full matrix. The first integrated review flagged a missing precondition check on ordinary payment applications. The compiled receipt test offered the operation with its precondition set to false before the fix. [The correction](https://github.com/rainerp-com/2rain-greenfield/commit/ebdae987f97b27b34c59983586646b6427891b27) uses the same predicate check as the paired operation. After the fix the test binds only the true case and the disabled review returns 422 without an operation call. The record covers the branch through this correction. The separately recorded staff assignment test joined it before the full matrix.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50164265355) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50166505254) passed at `4ef08b558`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-supplier-settlement.test.ts test/postgres/staff-stock-cycle.test.ts test/postgres/staff-receipt-payable.test.ts test/postgres/staff-return-refund.test.ts test/postgres/staff-stock-planning.test.ts test/unit/open-item-issue-apply.test.ts test/integration/surface-data-binding.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PAYMENT-APPLY-FORM-1","base":"7c66da8b5a042ad1c4ff635e81169dc0ec477c7f","head":"ebdae987f97b27b34c59983586646b6427891b27","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/surface-contract.ts","apps/web/src/surface-runtime.ts","package.json","packages/canonical-model/src/open-item-detail.ts","packages/customization/src/staff-role-selection.ts","test/architecture/repository-hygiene.test.ts","test/helpers/reachability-producers.ts","test/helpers/staff-applied-receipt.ts","test/helpers/staff-payment-form.ts","test/helpers/staff-receipt-payment.ts","test/helpers/staff-supplier-settlement.ts","test/integration/surface-data-binding.test.ts","test/postgres/staff-supplier-settlement.test.ts","test/unit/learn-tour.test.ts","test/unit/open-item-issue-apply.test.ts","test/unit/staff-role-selection.test.ts"],"symbols":[]}
```
