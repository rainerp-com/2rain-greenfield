# BUILDER-PLAN-PROGRESS-1 — Count partial quantities against the original lines

Status: Merged in [PR #295](https://github.com/rainerp-com/2rain-greenfield/pull/295) at `2b60b4faa`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49188209305).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49179336561

## Claims

Both incoming and outgoing plans support partial progress against an original line with a unit and an exact quantity.

## Decisions

Test the existing scoped relation and the existing progress lifecycle alongside the original quantity, return, credit and billing checks.

## Slices

The [database test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49165095742) entered 2.25, used the remaining quantity, then reopened each confirmation. It compared allocations and remaining quantities for both directions.

## Controls

A different unit and an excess of one billionth are refused. The test checks a draft has no effect and reopening restores only the linked portion.

## Gates

Astra accepted `fd24182a1`. Focused PostgreSQL, TypeScript and lint passed.

## Test it yourself

Run `node --import tsx --test test/postgres/progress-customize.test.ts`.

## Filed

This uses a compiled test configuration. Each link counts progress independently of physical stock and accounting.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PLAN-PROGRESS-1","base":"41177a625b83b5d25fcc2278a89b7f0a819f3488","head":"fd24182a1d30fffaae8191c8d4f375512afb6a36","changedPaths":["test/helpers/planned-line-progress.ts","test/postgres/progress-customize.test.ts"],"symbols":[{"path":"test/helpers/planned-line-progress.ts","name":"plannedProgress"}]}
```
