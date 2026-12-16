# BUILDER-REFUND-CHOICE-LIVE-1 — Use current refund choices in signed-in drafting

Status: Merged in [PR #327](https://github.com/rainerp-com/2rain-greenfield/pull/327) at `850637258`. [Queue CI](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49779796683) passed.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49774431929

## Claims

Read the published credit and customer choices with the current policy, then recheck the generation and policy epoch before saving a guided draft.

## Decisions

The model is scripted and calls the internal service. It cannot approve or activate the draft. A stale outer view saved a draft in the [negative test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49746555460). The private read scope closed that gap. The range includes the local test matrix registration.

## Slices

[Implementation at `649830d9b`](https://github.com/rainerp-com/2rain-greenfield/commit/649830d9b133cd159c51760f43c06bdeec7e413c). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49746569833).

## Controls

[Mutation checks](../../../test/evidence/BUILDER-REFUND-CHOICE-LIVE-1.expected-red.json) identify the assertion expected to fail for each changed condition.

## Gates

All 14 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49773233576) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49774431929) checks the integrated tree at `441a95a2a`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-refund-draft.test.ts` on the combined checkout with the test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REFUND-CHOICE-LIVE-1","base":"2ffb528082a2f2d60bce9e001c1d91699b8c51ec","head":"649830d9b133cd159c51760f43c06bdeec7e413c","changedPaths":["packages/customization/src/ai-draft.ts","packages/postgres-provider/src/customization-service.ts","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/evidence/BUILDER-REFUND-CHOICE-LIVE-1.expected-red.json","test/postgres/staff-refund-draft.test.ts"],"symbols":[]}
```
