# CI-COMPOSED-FILES-1 — Check composed browser specs on demand

Status: Merged in [PR #335](https://github.com/rainerp-com/2rain-greenfield/pull/335) at `95b9a5faa`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49993818165).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49986535127

## Claims

A focused dispatch accepts the standard composed browser filename suffix.

## Decisions

Full CI and file count limits stay unchanged.

## Slices

[Implementation at `0b5175ef9`](https://github.com/rainerp-com/2rain-greenfield/commit/0b5175ef95db583d2672e8b3f2b064f9a29c41c8). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49974755003).

## Controls

The same real file failed selection before the edit and passed afterward. Existing tests and six refusal cases were checked.

## Gates

All 16 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49985668138) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49986535127) checks the integrated tree at `ab32ef6c0`.

## Test it yourself

Run `node --import tsx --test test/architecture/evidence-on-demand.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-COMPOSED-FILES-1","base":"a6f856d14b944dc5e6684e6945e780aa4b254572","head":"0b5175ef95db583d2672e8b3f2b064f9a29c41c8","changedPaths":[".github/workflows/evidence.yml"],"symbols":[]}
```
