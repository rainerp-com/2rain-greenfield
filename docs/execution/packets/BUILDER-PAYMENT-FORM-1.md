# BUILDER-PAYMENT-FORM-1 — Enter a supplier payment on the signed-in form

Status: Merged in [PR #335](https://github.com/rainerp-com/2rain-greenfield/pull/335) at `95b9a5faa`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49993818165).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49986535127

## Claims

Chromium serializes the rendered payment form offline. The existing signed-in transport submits the chosen supplier and every field, including CAD from the dropdown.

## Decisions

Fixture permissions remain. Issue, retry, settlement, reversal and reconciliation use the service.

## Slices

[Implementation at `9d78d5a7c`](https://github.com/rainerp-com/2rain-greenfield/commit/9d78d5a7c9d67efb5d1cab485d5cc1e0d02c9ecd). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49981295109).

## Controls

Filling the currency as text failed before the correction. The test checks the exact submitted values, saved draft and unchanged journal before issue.

## Gates

All 16 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49985668138) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49986535127) checks the integrated tree at `ab32ef6c0`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PAYMENT-FORM-1","base":"b2d4ae83b5073423d5110ddc7141e3e24a8da1ba","head":"9d78d5a7c9d67efb5d1cab485d5cc1e0d02c9ecd","changedPaths":["test/helpers/staff-payment-form.ts","test/helpers/staff-receipt-payment.ts"],"symbols":[]}
```
