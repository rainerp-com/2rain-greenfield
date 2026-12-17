# BUILDER-ISSUE-FORM-REVIEW-1 — Review supplier bills and payments through published forms

Status: Merged in [PR #338](https://github.com/rainerp-com/2rain-greenfield/pull/338) at `9fbc8fb72`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50113609504).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50102550232

## Claims

The signed-in session submits the published bill and payment issue forms. Chromium parses the forms with scripts disabled.

## Decisions

Use the published operations. The fixture supplies initial access. No change to production authority.

## Slices

[Implementation at `4622079e5`](https://github.com/rainerp-com/2rain-greenfield/commit/4622079e5804c890ae760426e08c21e6f5f9ebea). Focused checks passed for [receipt-payable](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50012582039/job/154165772641).

## Controls

The preview must preserve the record and operation, match the reviewed amount and both posting legs, and leave the header and journal untouched. The next packet extends these same helpers to confirm a payment.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50099101441) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50102550232) passed at `c6d982db3`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-ISSUE-FORM-REVIEW-1","base":"653f74bb192462aa3dbd6821836e1982747f9904","head":"4622079e5804c890ae760426e08c21e6f5f9ebea","changedPaths":["test/helpers/staff-payment-form.ts","test/helpers/staff-receipt-payment.ts"],"symbols":[]}
```
