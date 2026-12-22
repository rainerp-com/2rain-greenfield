# OPEN-ITEM-TARGET-CONTRACT-1 — Declare an issue that consumes an existing credit

Status: Merged in [PR #332](https://github.com/rainerp-com/2rain-greenfield/pull/332) at `7444d0c41`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49954748030).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49926978870

## Claims

The optional declaration replaces the target issue. The original source issue and older readers retain their prior contracts. A release using the new binding requires reader 126.

## Decisions

The declaration does not activate a customer release. The integrated change adds a further check that both operations are unconditional.

## Slices

[Implementation at `f56fca62a`](https://github.com/rainerp-com/2rain-greenfield/commit/f56fca62a55d61c48d592e8f8783fe42276b9f66). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49898421061/job/153778361866).

## Controls

The tests cover a target without a posting rule, the wrong issue operation and a reader below the required version.

## Gates

All 16 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49916390238) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49926978870) checks the integrated tree at `37fa78b7a`.

## Test it yourself

Run `node --import tsx --test test/unit/open-item-issue-apply.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OPEN-ITEM-TARGET-CONTRACT-1","base":"d46d3f530f0e60431b3306aa8c804ca46690bcb1","head":"f56fca62a55d61c48d592e8f8783fe42276b9f66","changedPaths":["packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/engine-transition-moves.ts","packages/canonical-model/src/open-item-schema.ts","packages/canonical-model/src/open-item.ts","packages/canonical-model/src/reader-rungs.ts","test/unit/open-item-issue-apply.test.ts"],"symbols":[]}
```
