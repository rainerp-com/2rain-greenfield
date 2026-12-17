# BUILDER-PURCHASE-BOOKS-SETUP-1 — Set up the accounts for a stock purchase and supplier payment

Status: Merged in [PR #331](https://github.com/rainerp-com/2rain-greenfield/pull/331) at `f4fc85482`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49890772441).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467

## Claims

The provisioned bookkeeper starts the books through published operations. Payable is added after the missing-account refusal. The same helper adds cash for settlement without starting the books again.

## Decisions

The company role and stock assignment still require a fixture operator. Negative tests can manipulate accounts in an isolated transaction to check ambiguity and stale approvals.

## Slices

[Implementation at `58fa50f18`](https://github.com/rainerp-com/2rain-greenfield/commit/58fa50f188d069ffd64ebd40c16fa4b8a1176362). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49861445913/job/153647236311).

## Controls

The [stored charge](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49861445913/job/153647236072) and [scope tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49861445913/job/153647236146) passed independently. Missing and ambiguous payable accounts still refuse. The following packet compares posted legs with the actual IDs.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49876780458) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467) checks the integrated tree at `e5fa0443e`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PURCHASE-BOOKS-SETUP-1","base":"b572900480f30265743599900a62e6b7d5e5fabf","head":"58fa50f188d069ffd64ebd40c16fa4b8a1176362","changedPaths":["test/helpers/actual-receipt-books.ts","test/helpers/staff-books-start.ts","test/helpers/staff-receipt-payment.ts","test/helpers/staff-stored-receipt.ts","test/postgres/staff-receipt-payable.test.ts"],"symbols":[]}
```
