# BUILDER-REVIEW-FIELDS-1 — Group related fields in a single review

Status: Merged in [PR #335](https://github.com/rainerp-com/2rain-greenfield/pull/335) at `95b9a5faa`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49993818165).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49986535127

## Claims

Customize can submit one field unchanged or two to six fields on the same record type through an existing change set.

## Decisions

The browser checked two fields. Unit coverage includes a sparse entry on row six. This does not extend signed-in staff privileges.

## Slices

[Implementation at `c11b9fbd1`](https://github.com/rainerp-com/2rain-greenfield/commit/c11b9fbd131301085897b47fc53cd3d8a939ab3d). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49977773440).

## Controls

Two controls failed before the change. The complete draft preserves field order while an unnamed partial row stops the submission. The browser verified both labels at review and both values after saving.

## Gates

All 16 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49985668138) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49986535127) checks the integrated tree at `ab32ef6c0`.

## Test it yourself

Run `pnpm exec playwright test --config apps/web/playwright.customization-fields.config.ts apps/web/test/browser/customize-journey-fields.composed-application.spec.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REVIEW-FIELDS-1","base":"c7a38bc83ce953ce99e1b29986989054945a87a4","head":"c11b9fbd131301085897b47fc53cd3d8a939ab3d","changedPaths":["apps/web/src/customize-screen.ts","apps/web/test/browser/customize-journey-fields.composed-application.spec.ts","test/unit/customize-screen.test.ts"],"symbols":[]}
```
