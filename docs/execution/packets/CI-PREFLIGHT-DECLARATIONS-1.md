# CI-PREFLIGHT-DECLARATIONS-1 — Emit public TypeScript declarations before dispatching the full matrix

Status: Merged in [PR #330](https://github.com/rainerp-com/2rain-greenfield/pull/330) at `807dcf69c`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49870228689).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627

## Claims

Preflight now checks declaration emission in an isolated output directory. An earlier type check passed code whose inferred return type could not be named in a declaration.

## Decisions

The declaration command reproduced TS2742 on the affected tree in 73 seconds locally. The corrected hosted declaration step took 36 seconds. Full CI remains required.

## Slices

[Implementation at `68f9deb1c`](https://github.com/rainerp-com/2rain-greenfield/commit/68f9deb1c5a44687aef9a366367ef195584e4eb2). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49838896236/job/153566791312).

## Controls

[Two controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49838910365) distinguish a missing declaration check from a declared step that never runs.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49854428428) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627) checks the integrated tree at `605b48b89`.

## Test it yourself

Run `node --import tsx --test test/architecture/preflight.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-PREFLIGHT-DECLARATIONS-1","base":"640d8d98e73374ee79c2a5b06cb268f575cec478","head":"68f9deb1c5a44687aef9a366367ef195584e4eb2","changedPaths":["scripts/preflight.mjs","test/architecture/preflight.test.ts","test/evidence/CI-PREFLIGHT-DECLARATIONS-1.expected-red.json"],"symbols":[]}
```
