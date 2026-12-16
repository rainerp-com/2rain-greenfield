# BUILDER-PAYMENT-REVERSE-1 — Correct a supplier payment

Status: Merged in [PR #327](https://github.com/rainerp-com/2rain-greenfield/pull/327) at `850637258`. [Queue CI](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49779796683) passed.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49774431929

## Claims

Remove the application, restore both balances, reverse cash and payable once and then reverse the CAD 32.47 bill.

## Decisions

The expense bill used an installed configuration. A stock bill must clear its own receipt.

## Slices

[Implementation at `54aa49c56`](https://github.com/rainerp-com/2rain-greenfield/commit/54aa49c56d5c4fbc8cfc53abc5d84bb0c1db58e8). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49741729664).

## Controls

[Mutation checks](../../../test/evidence/BUILDER-PAYMENT-REVERSE-1.expected-red.json) identify the assertion expected to fail for each changed condition.

## Gates

All 14 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49773233576) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49774431929) checks the integrated tree at `441a95a2a`.

## Test it yourself

Run `node --import tsx --test test/postgres/builder-payable.test.ts` on the combined checkout with the test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PAYMENT-REVERSE-1","base":"602978bf7d7daa61f76b6ff72b07cd5b1d17320d","head":"54aa49c56d5c4fbc8cfc53abc5d84bb0c1db58e8","changedPaths":["test/evidence/BUILDER-PAYMENT-REVERSE-1.expected-red.json","test/postgres/builder-payable.test.ts"],"symbols":[]}
```
