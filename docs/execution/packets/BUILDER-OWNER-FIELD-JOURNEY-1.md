# BUILDER-OWNER-FIELD-JOURNEY-1 — Measure a second field type on a saved record

Status: Merged in [PR #335](https://github.com/rainerp-com/2rain-greenfield/pull/335) at `95b9a5faa`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49993818165).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49986535127

## Claims

A contact showed both a text value and a whole number under their matching labels after reload.

## Decisions

The browser measured field entry and processing on an isolated company. It did not measure human review. The grouped change later combines the two submissions.

## Slices

[Implementation at `027b2d528`](https://github.com/rainerp-com/2rain-greenfield/commit/027b2d52888efbfc0ceab2bcf5d128bd0fcf3e7d). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49974755003).

## Controls

The number input must be a numeric control. Each saved value must match its own label after reload.

## Gates

All 16 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49985668138) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49986535127) checks the integrated tree at `ab32ef6c0`.

## Test it yourself

Run `pnpm exec playwright test --config apps/web/playwright.customization-fields.config.ts apps/web/test/browser/customize-journey-fields.composed-application.spec.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-OWNER-FIELD-JOURNEY-1","base":"a6f856d14b944dc5e6684e6945e780aa4b254572","head":"027b2d52888efbfc0ceab2bcf5d128bd0fcf3e7d","changedPaths":["apps/web/test/browser/customize-journey-fields.composed-application.spec.ts"],"symbols":[]}
```
