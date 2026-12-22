# BUILDER-PAYMENT-FORM-CONFIRM-1 — Confirm and retry a replacement payment

Status: Merged in [PR #338](https://github.com/rainerp-com/2rain-greenfield/pull/338) at `9fbc8fb72`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50113609504).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50102550232

## Claims

The replacement payment uses the returned confirmation form. The session posts it to the signing server.

## Decisions

Use the published operations. The fixture supplies initial access. No change to production authority.

## Slices

[Implementation at `098a2e991`](https://github.com/rainerp-com/2rain-greenfield/commit/098a2e991128671dc32e6038edc2b88c4c95764c). Focused checks passed for [receipt-payable](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50085269589/job/154416699113).

## Controls

Another server refuses the confirmation. Retrying on the original server must show linked evidence for that payment and preserve the consumed approval and posted journal. The test checks the reversal against the original accounts. Settlement still uses the service.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50099101441) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50102550232) passed at `c6d982db3`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PAYMENT-FORM-CONFIRM-1","base":"4622079e5804c890ae760426e08c21e6f5f9ebea","head":"098a2e991128671dc32e6038edc2b88c4c95764c","changedPaths":["test/helpers/staff-payment-form.ts","test/helpers/staff-receipt-payment.ts"],"symbols":[]}
```
