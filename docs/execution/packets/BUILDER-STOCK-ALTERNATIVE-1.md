# BUILDER-STOCK-ALTERNATIVE-1 — Distinguish two inventory accounts on receipt

Status: Merged in [PR #334](https://github.com/rainerp-com/2rain-greenfield/pull/334) at `8e92ac211`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49982481257).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49976223095

## Claims

The owner creates two inventory accounts. The review requires an explicit selection before the operator assigns 1210. The test checks the account on the stored receipt journal.

## Decisions

The signed-in forms create the accounts. An operator still assigns them. This run includes the later shared helper.

## Slices

[Implementation at `9dd738784`](https://github.com/rainerp-com/2rain-greenfield/commit/9dd7387845cf97580826551c054bffd831967b7d). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49969520033).

## Controls

Leaving the inventory account out of the selection fails even when only one account is eligible.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49975511211) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49976223095) checks the integrated tree at `b2d4ae83b`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STOCK-ALTERNATIVE-1","base":"0e963cb6a47154222439cc092af45d10b4554989","head":"9dd7387845cf97580826551c054bffd831967b7d","changedPaths":["test/helpers/staff-stock-choices.ts","test/helpers/staff-stored-receipt.ts"],"symbols":[]}
```
