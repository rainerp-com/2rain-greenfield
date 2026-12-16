# BUILDER-REFUND-PARITY-1 — Generate the same editable refund from guided AI and Customize

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Use the existing change set and apply it to the editable projection of a normalized release. Both credit mappings matched.

## Decisions

A refund definition does not move cash. Payment, retry and reversal still need an operational test.

## Slices

[Implementation at `239099f01`](https://github.com/rainerp-com/2rain-greenfield/commit/239099f01acac20b0c3893bf3442b559ae7d3972). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[3 mutation checks](../../../test/evidence/BUILDER-REFUND-PARITY-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

[All 64 focused tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49737134755) and [eight controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49737141051) passed. The scripted model used a supplied list of readable records. The signed-in provider still needs to supply that list.

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/customer-credit-refund-parity.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REFUND-PARITY-1","base":"c3d5bea5136c093fdad6cf660eb55559619125b0","head":"239099f01acac20b0c3893bf3442b559ae7d3972","changedPaths":["package.json","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/targets.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BUILDER-REFUND-PARITY-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/customer-credit-refund-parity.test.ts"],"symbols":[{"path":"packages/customization/src/ai-draft-kinds.ts","name":"offeredChangeSetSelections"},{"path":"packages/customization/src/ai-draft-kinds.ts","name":"changeSetSelectionSchema"}]}
```
