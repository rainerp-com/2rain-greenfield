# BUILDER-INCOMING-MATCH-1 — Compare a configured supplier charge with the incoming line

Status: Merged in [PR #295](https://github.com/rainerp-com/2rain-greenfield/pull/295) at `2b60b4faa`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49188209305).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49179336561

## Claims

The normalized supply plan, progress and payable can share the same order fields with an order-only price check. The delivery link encounters a specific reversal constraint.

## Decisions

Read the plan from the Buying worklist. Use the bound fields and sample values in the existing variance calculation. Attempt to configure a delivery claim through the same lifecycle declarations.

## Slices

The [focused tests](https://github.com/rainerp-com/2rain-greenfield/blob/83e9ca99afbe5303db346ad6be54e263e85c952e/test/unit/document-match-customize.test.ts) accepted CAD 8.13 for 2.5 units at CAD 3.25. CAD 8.14 exceeded the zero tolerance by a cent.

## Controls

Wrong currency, incompatible units, stale line amounts and excess quantity are refused. The intake link fails its progress prerequisite because Void does not return to Draft.

## Gates

Astra accepted `83e9ca99a`. The first review called for an explicit check of the supply flow. Both matching tests passed again with the normalized supply and shared quantity checks.

## Test it yourself

Run `node --import tsx --test test/unit/document-match-customize.test.ts`.

## Filed

This is a pure calculation on declared roles. There is no live payment hold, receipt clearing or payable generation from the incoming request.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-INCOMING-MATCH-1","base":"dab2883179ff996c9c5595e7dc8ae2ac86befe3b","head":"83e9ca99afbe5303db346ad6be54e263e85c952e","changedPaths":["test/helpers/builder-incoming-match.ts","test/helpers/builder-payable.ts","test/unit/document-match-customize.test.ts"],"symbols":[{"path":"test/helpers/builder-incoming-match.ts","name":"incomingMatch"}]}
```
