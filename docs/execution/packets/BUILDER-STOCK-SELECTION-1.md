# BUILDER-STOCK-SELECTION-1 — Review explicit stock account choices

Status: Merged in [PR #333](https://github.com/rainerp-com/2rain-greenfield/pull/333) at `ef26d9d5f`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49967800434).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127

## Claims

The review reads eligible accounts again and validates the caller’s choices. Existing assignments remain fixed. No account is selected automatically.

## Decisions

The caller supplies the authorized context and transaction. This change cannot save assignments, change permissions or display a form.

## Slices

[Implementation at `b72e855f2`](https://github.com/rainerp-com/2rain-greenfield/commit/b72e855f274f32cc2eb7846498b0e1a481a4ccea). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49956649531).

## Controls

The linked purchase and sale tests exercised the first version. A repeated slot could hide a conflicting account. Both orders of the same conflicting answers now fail the selection. All nine final unit checks passed locally.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49958818338) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127) checks the integrated tree at `0e963cb6a`.

## Test it yourself

Run `node --import tsx --test test/unit/published-stock-books-selection.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STOCK-SELECTION-1","base":"721ea4ac52d544cef36ac572efb826bfc34ab198","head":"b72e855f274f32cc2eb7846498b0e1a481a4ccea","changedPaths":["packages/postgres-provider/src/published-stock-books-selection.ts","test/helpers/staff-stock-choices.ts","test/unit/published-stock-books-selection.test.ts"],"symbols":[]}
```
