# OPEN-ITEM-TARGET-FORM-1 — Select one of two credits in the signed-in refund form

Status: Merged in [PR #333](https://github.com/rainerp-com/2rain-greenfield/pull/333) at `ef26d9d5f`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49967800434).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127

## Claims

For both receipt and deposit designs, the staff form distinguished two credits named Advance by number. Applying CAD 12 to the second CAD 25 credit left CAD 13.

## Decisions

The test uses HTTP with provisioned accounts. The retry checks status and stored effects, without comparing response bodies.

## Slices

[Implementation at `e9ce2bddf`](https://github.com/rainerp-com/2rain-greenfield/commit/e9ce2bddfd672ca8f5c7cdf663be0a706327fefb). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49921242200).

## Controls

The test checks the first credit, existing data and ledger rows and repeats the confirmation. An unrelated operator cannot use it.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49958818338) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127) checks the integrated tree at `0e963cb6a`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-refund-settlement.test.ts test/postgres/staff-deposit-settlement.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OPEN-ITEM-TARGET-FORM-1","base":"a856f0d13c9ddf092121035e37c62abd37ccc25f","head":"e9ce2bddfd672ca8f5c7cdf663be0a706327fefb","changedPaths":["test/helpers/staff-refund-settlement.ts","test/helpers/staff-target-choice.ts"],"symbols":[]}
```
