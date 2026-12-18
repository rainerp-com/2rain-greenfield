# BUILDER-PAYMENT-APPLICATION-DETAILS-1 — Identify the documents settled by a payment

Status: Merged in [PR #341](https://github.com/rainerp-com/2rain-greenfield/pull/341) at `32f0ef154`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50208771039).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50166505254

## Claims

Show the reference and amount of each readable application. The displayed total must match the payment header. The reads do not share one database snapshot.

## Decisions

Keep role selection separate from access grants. Require existing authorization and approval for a payment application.

## Slices

[Implementation at `0dc5999f2`](https://github.com/rainerp-com/2rain-greenfield/commit/0dc5999f25c86627d227d577f83c63418b5e0b52). The following focused jobs passed for [test/postgres/staff-stock-cycle.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157373704/job/154670930478) and [test/postgres/staff-receipt-payable.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157373704/job/154670930636) and [test/postgres/staff-return-refund.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157373704/job/154670930429) and [test/unit/open-item-issue-apply.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157373704/job/154670930484).

## Controls

Check the receipt and supplier payment after settlement and on the return journey. Multiple applications, incomplete results and a document that cannot be read have unit checks.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50164265355) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50166505254) passed at `4ef08b558`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-cycle.test.ts test/postgres/staff-receipt-payable.test.ts test/postgres/staff-return-refund.test.ts test/unit/open-item-issue-apply.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PAYMENT-APPLICATION-DETAILS-1","base":"aeefc2fa462201e8a3aad1d9d972c48ac74e26b4","head":"0dc5999f25c86627d227d577f83c63418b5e0b52","changedPaths":["apps/web/src/surface-runtime.ts","test/helpers/staff-payment-form.ts","test/unit/open-item-issue-apply.test.ts"],"symbols":[]}
```
