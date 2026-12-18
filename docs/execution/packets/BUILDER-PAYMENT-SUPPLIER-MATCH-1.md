# BUILDER-PAYMENT-SUPPLIER-MATCH-1 — Distinguish identical supplier bills during partial settlement

Status: Merged in [PR #341](https://github.com/rainerp-com/2rain-greenfield/pull/341) at `32f0ef154`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50208771039).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50166505254

## Claims

Only the bill of the selected supplier is offered. Two service-issued bills each start at CAD 32.47. Applying CAD 12.33 leaves CAD 20.14 due on one.

## Decisions

Keep role selection separate from access grants. Require existing authorization and approval for a payment application.

## Slices

[Implementation at `d518ddb72`](https://github.com/rainerp-com/2rain-greenfield/commit/d518ddb720edaaa745ddd7c5fd1ebd67ae8c32af). The following focused jobs passed for [test/postgres/staff-supplier-settlement.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50159420305/job/154678130619).

## Controls

Refuse a different supplier and one cent above the payment. Check both balances, the application, the ledger and the approval after retry.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50164265355) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50166505254) passed at `4ef08b558`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-supplier-settlement.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PAYMENT-SUPPLIER-MATCH-1","base":"0dc5999f25c86627d227d577f83c63418b5e0b52","head":"d518ddb720edaaa745ddd7c5fd1ebd67ae8c32af","changedPaths":["test/helpers/staff-payment-form.ts","test/helpers/staff-supplier-settlement.ts","test/postgres/staff-supplier-settlement.test.ts"],"symbols":[]}
```
