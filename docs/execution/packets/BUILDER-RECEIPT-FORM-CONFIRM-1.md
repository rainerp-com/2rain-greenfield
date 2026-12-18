# BUILDER-RECEIPT-FORM-CONFIRM-1 — Confirm a customer receipt through its published form

Status: Merged in [PR #340](https://github.com/rainerp-com/2rain-greenfield/pull/340) at `7c66da8b5`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157125162).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146986886

## Claims

The two owner-designed stock cases review and confirm a customer receipt through the same form path used for replacement supplier payments. The application of the receipt to the invoice remains a service call.

## Decisions

Use the published operations. The fixture supplies initial access. No change to production authority.

## Slices

[Implementation at `2520518c6`](https://github.com/rainerp-com/2rain-greenfield/commit/2520518c63544f846ead018e0b1ad2f560f6c83e). Focused checks passed for [test/postgres/staff-stock-cycle.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50131117218/job/154578544207) and [test/postgres/staff-return-refund.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50131117218/job/154578544114) and [test/postgres/staff-stock-planning.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50131117218/job/154578544281) and [test/postgres/staff-receipt-payable.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50131117218/job/154578544262).

## Controls

The preview must preserve the draft, invoice and ledger. The other pilot must return the expected refusal. After retry, one consumed approval remains unchanged, one two-leg posting exists and the invoice is still open. The installed-stock test checks service trust replay. Form controls are parsed with scripts disabled.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50145957451) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146986886) passed at `ec2bcb2a0`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-cycle.test.ts test/postgres/staff-return-refund.test.ts test/postgres/staff-stock-planning.test.ts test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RECEIPT-FORM-CONFIRM-1","base":"359ba0212b16a0ae27f64ea5082639aa0384af0f","head":"2520518c63544f846ead018e0b1ad2f560f6c83e","changedPaths":["test/helpers/staff-applied-receipt.ts","test/helpers/staff-fulfilled-sale.ts","test/helpers/staff-payment-form.ts","test/helpers/staff-receipt-payment.ts"],"symbols":[]}
```
