# BUILDER-STAFF-ORDER-FIGURES-1 — Read assigned order totals through the signed-in service

Status: Merged in [PR #333](https://github.com/rainerp-com/2rain-greenfield/pull/333) at `ef26d9d5f`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49967800434).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127

## Claims

The two totals started at zero. On order reached ten before Committed reached six. Revocation stopped the same read.

## Decisions

Only the custom orders contribute nonzero quantities. Location status remains unavailable. This check does not establish usable or projected stock on a page.

## Slices

[Implementation at `6cebc1a9a`](https://github.com/rainerp-com/2rain-greenfield/commit/6cebc1a9affec2736b5c0bae682e522c9a865537). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49955199841).

## Controls

The check requests the totals with all their operands, compares the exact product and requires the complete figures request to refuse location_list.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49958818338) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127) checks the integrated tree at `0e963cb6a`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-published-assignment.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-ORDER-FIGURES-1","base":"721ea4ac52d544cef36ac572efb826bfc34ab198","head":"6cebc1a9affec2736b5c0bae682e522c9a865537","changedPaths":["test/postgres/staff-published-assignment.test.ts"],"symbols":[]}
```
