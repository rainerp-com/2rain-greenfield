# BUILDER-REFUND-FORM-VOID-1 — Reuse the signed-in void form for both refund sources

Status: Merged in [PR #339](https://github.com/rainerp-com/2rain-greenfield/pull/339) at `9e57e223d`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50132127940).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50121521782

## Claims

The receipt and deposit refund tests share the supplier payment void helper. Each submits the published confirmation after service unapplication. The same tests still exercise the neighboring credit and the exact posting accounts.

## Decisions

Use the published operations. The fixture supplies initial access. No change to production authority.

## Slices

[Implementation at `06593c2b4`](https://github.com/rainerp-com/2rain-greenfield/commit/06593c2b4f3780c792fe6fd78eea1f796e24099d). Focused checks passed for [receipt-payable](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50115066688/job/154522102351) and [refund-settlement](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50115066688/job/154522102378) and [deposit-settlement](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50115066688/job/154522102344).

## Controls

A changed revision must refuse. Confirmation must mirror the refund and keep the full credit available. Retrying must preserve the payment header, active application set, journal and receipt invocation. The checks use HTTP and script-free Chromium form parsing.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50118283520) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50121521782) passed at `7408ced8c`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts test/postgres/staff-refund-settlement.test.ts test/postgres/staff-deposit-settlement.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REFUND-FORM-VOID-1","base":"2744fa02316a5a7e1eb1bf9513f176a9ed1c6042","head":"06593c2b4f3780c792fe6fd78eea1f796e24099d","changedPaths":["test/helpers/staff-payment-form.ts","test/helpers/staff-receipt-payment.ts","test/helpers/staff-refund-settlement.ts"],"symbols":[]}
```
