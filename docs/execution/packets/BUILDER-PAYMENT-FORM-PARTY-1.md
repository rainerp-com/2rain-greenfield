# BUILDER-PAYMENT-FORM-PARTY-1 — Enter customer receipts and supplier payments from their published forms

Status: Merged in [PR #340](https://github.com/rainerp-com/2rain-greenfield/pull/340) at `7c66da8b5`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157125162).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146986886

## Claims

The signed-in operator enters the amount and selects a party. A shared helper uses the supplier or customer relation as configured. Chromium parses controls with scripts off. No new posting or AI code.

## Decisions

Use the published operations. The fixture supplies initial access. No change to production authority.

## Slices

[Implementation at `5beacf073`](https://github.com/rainerp-com/2rain-greenfield/commit/5beacf073e384c7bc067e89c8e154ce98565624e). Focused checks passed for [test/postgres/staff-stock-cycle.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50127265522/job/154565032506) and [test/postgres/staff-return-refund.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50127265522/job/154565032654) and [test/postgres/staff-stock-planning.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50127265522/job/154565032668) and [test/postgres/staff-receipt-payable.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50127265522/job/154565032706).

## Controls

The selected party must be offered and sent. The stored draft must have the expected ID, party, state and currency. The name and date are checked on submission only.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50145957451) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146986886) passed at `ec2bcb2a0`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-cycle.test.ts test/postgres/staff-return-refund.test.ts test/postgres/staff-stock-planning.test.ts test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PAYMENT-FORM-PARTY-1","base":"51c233ce791998411b7707456cc4abbbabf671ff","head":"5beacf073e384c7bc067e89c8e154ce98565624e","changedPaths":["test/helpers/staff-applied-receipt.ts","test/helpers/staff-fulfilled-sale.ts","test/helpers/staff-payment-form.ts","test/helpers/staff-receipt-payment.ts"],"symbols":[]}
```
