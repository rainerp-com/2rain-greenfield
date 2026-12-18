# BUILDER-PAYMENT-OPEN-BALANCES-1 — Find matching open documents from a posted payment

Status: Merged in [PR #341](https://github.com/rainerp-com/2rain-greenfield/pull/341) at `32f0ef154`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50208771039).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50166505254

## Claims

An authorized reader can see open documents for the same company, party and currency. The posted receipt or payment is the starting point.

## Decisions

Keep role selection separate from access grants. Require existing authorization and approval for a payment application.

## Slices

[Implementation at `b04775eaa`](https://github.com/rainerp-com/2rain-greenfield/commit/b04775eaaf26ff1258dfa7b5c5e30ea64dacf371). The following focused jobs passed for [test/postgres/staff-stock-cycle.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146552583/job/154632765963) and [test/postgres/staff-receipt-payable.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146552583/job/154632765914) and [test/postgres/staff-return-refund.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146552583/job/154632765967) and [test/unit/open-item-issue-apply.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146552583/job/154632765943).

## Controls

The signed-in sale, purchase and return tests check reference and balance. The link disappears after service settlement. Unit checks cover incomplete lists, party filtering and ambiguous references.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50164265355) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50166505254) passed at `4ef08b558`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-cycle.test.ts test/postgres/staff-receipt-payable.test.ts test/postgres/staff-return-refund.test.ts test/unit/open-item-issue-apply.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PAYMENT-OPEN-BALANCES-1","base":"83bbcdde82628214acd705d87a27898450acba4f","head":"b04775eaaf26ff1258dfa7b5c5e30ea64dacf371","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","test/helpers/staff-applied-receipt.ts","test/helpers/staff-payment-form.ts","test/helpers/staff-receipt-payment.ts","test/unit/open-item-issue-apply.test.ts"],"symbols":[]}
```
