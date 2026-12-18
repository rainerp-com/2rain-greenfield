# BUILDER-PAYMENT-ACCOUNT-GUIDANCE-1 — Explain missing or inactive accounts during posting review

Status: Merged in [PR #340](https://github.com/rainerp-com/2rain-greenfield/pull/340) at `7c66da8b5`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157125162).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146986886

## Claims

An unqualified missing account or an inactive account now gives setup guidance. No change to how an account is assigned. Qualified and unrelated failures stay outside this formatter.

## Decisions

Use the published operations. The fixture supplies initial access. No change to production authority.

## Slices

[Implementation at `84bcc1866`](https://github.com/rainerp-com/2rain-greenfield/commit/84bcc1866f56596b635a70492b9e34c1733d4aaf). Focused checks passed for [test/unit/reverse-on-surface.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50130427294/job/154576108957) and [test/postgres/staff-receipt-payable.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50130427294/job/154576108949).

## Controls

The new unit cases failed before the fix. Missing cash must show guidance without confirmation, preserve the draft, ledger and active allocations, then allow the same draft to post after setup. Inactive account guidance has unit coverage only.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50145957451) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146986886) passed at `ec2bcb2a0`.

## Test it yourself

Run `node --import tsx --test test/unit/reverse-on-surface.test.ts test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PAYMENT-ACCOUNT-GUIDANCE-1","base":"5beacf073e384c7bc067e89c8e154ce98565624e","head":"84bcc1866f56596b635a70492b9e34c1733d4aaf","changedPaths":["apps/web/src/ledger-refusals.ts","test/helpers/staff-receipt-payment.ts","test/unit/reverse-on-surface.test.ts"],"symbols":[]}
```
