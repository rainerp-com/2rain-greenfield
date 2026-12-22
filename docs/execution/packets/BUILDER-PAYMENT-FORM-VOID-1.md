# BUILDER-PAYMENT-FORM-VOID-1 — Confirm and retry a replacement payment void

Status: Merged in [PR #339](https://github.com/rainerp-com/2rain-greenfield/pull/339) at `9e57e223d`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50132127940).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50121521782

## Claims

The signed-in purchase test submits the published payment void form. Chromium parses its controls without running page scripts. The test retries on the server that signed the confirmation.

## Decisions

Use the published operations. The fixture supplies initial access. No change to production authority.

## Slices

[Implementation at `2744fa023`](https://github.com/rainerp-com/2rain-greenfield/commit/2744fa02316a5a7e1eb1bf9513f176a9ed1c6042). Focused checks passed for [receipt-payable](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50113114855/job/154515245471).

## Controls

Changing the revision must fail before any journal or payment change. The original form must reverse the payment on the same accounts. Replay preserves the stored receipt invocation, journal and payment header. The bill remains payable, with no stock change. Applying and unapplying payments still use the service.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50118283520) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50121521782) passed at `7408ced8c`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PAYMENT-FORM-VOID-1","base":"7ce5ac180ac8cd58ad2be35cdc0bfa1a241e2b15","head":"2744fa02316a5a7e1eb1bf9513f176a9ed1c6042","changedPaths":["test/helpers/staff-payment-form.ts","test/helpers/staff-receipt-payment.ts"],"symbols":[]}
```
