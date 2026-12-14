# BUILDER-DECIMAL-BROWSER-1 — Verify whole and fractional previews in Chromium

Status: Merged in [PR #295](https://github.com/rainerp-com/2rain-greenfield/pull/295) at `2b60b4faa`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49188209305).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49179336561

## Claims

The signed-in Chromium journey now checks the required decimal after the optional whole number using the current line field label.

## Decisions

Retain the original optional whole number, parent link, mobile restrictions and unchanged draft count. Wait for the decimal preview and check the proposed change separately.

## Slices

The [previous run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49166921207/job/151248778974) timed out at the old label. The [focused browser run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49168386264) exercises both previews.

## Controls

The second preview must visibly identify the required decimal and its precision. The proposed change must name Units as required.

## Gates

Astra accepted `c9b2fd69d`. TypeScript and lint passed. Chromium passed locally and on the hosted runner.

## Test it yourself

Run `corepack pnpm test:browser`.

## Filed

This checks preview only. Signed-in publication is exercised by the PostgreSQL planning test.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-DECIMAL-BROWSER-1","base":"42a736caad26bd8cf57f9ab46b9f86192b2a8787","head":"c9b2fd69dbe457ba3f514abcad93230a191ef92b","changedPaths":["test/helpers/staff-builder-preview.ts"],"symbols":[{"path":"test/helpers/staff-builder-preview.ts","name":"previewJourney"}]}
```
