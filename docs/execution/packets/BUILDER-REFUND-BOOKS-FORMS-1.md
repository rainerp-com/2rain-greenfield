# BUILDER-REFUND-BOOKS-FORMS-1 — Use signed-in company forms before two customer refunds

Status: Merged in [PR #338](https://github.com/rainerp-com/2rain-greenfield/pull/338) at `9fbc8fb72`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50113609504).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50102550232

## Claims

The receipt and deposit cases start with no accounts or start date. Both set the date and add three accounts with the same company form helper.

## Decisions

Use the published operations. The fixture supplies initial access. No change to production authority.

## Slices

[Implementation at `dca165301`](https://github.com/rainerp-com/2rain-greenfield/commit/dca165301a0d99d00ab3f86216e91ee8ecac5cd1). Focused checks passed for [refund-settlement](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50088379471/job/154427795562) and [deposit-settlement](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50088379471/job/154427795460).

## Controls

The temporary setup membership must end before trading. Both tests compare six posted legs with the actual accounts. They exercise refusal, retry, settlement and reversal. Each uses a single cash account.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50099101441) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50102550232) passed at `c6d982db3`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-refund-settlement.test.ts test/postgres/staff-deposit-settlement.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REFUND-BOOKS-FORMS-1","base":"09df9a02e00f69680ce01ff245ed766b022abd01","head":"dca165301a0d99d00ab3f86216e91ee8ecac5cd1","changedPaths":["test/helpers/staff-refund-settlement.ts","test/postgres/staff-deposit-settlement.test.ts","test/postgres/staff-refund-settlement.test.ts"],"symbols":[]}
```
