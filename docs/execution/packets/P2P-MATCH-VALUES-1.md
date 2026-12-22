# P2P-MATCH-VALUES-1 — Read order and charge values through the selected roles

Status: Merged in [PR #316](https://github.com/rainerp-com/2rain-greenfield/pull/316) at `ce334a968`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49487672378).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49435356412

## Claims

The proposed charge calculation reads the selected order and bill fields. A posted delivery supplies the price, quantity cap and open clearing amount.

## Decisions

Use the price and settlement calculation already shared with document matching. Read the actual amount of each charge without rounding fractional minor units. Require the declared source links, scale, tolerance identity and parent records before evaluation.

## Slices

The [signed-in case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49419645220) read the order through the query gateway and receipt through the internal posted source. The order had five units at CAD 7. The delivery cost CAD 20. With proposed bill lines, CAD 20 matched, CAD 25 triggered a CAD 5 hold and six units exceeded the limit.

## Controls

Band A. [Twenty controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49429555850) cover record types, parents, source identity, order and bill fields, price, scale and prior settlement.

## Gates

Astra accepted `02677d8ba`. All 14 preflight checks passed.

## Test it yourself

Run `node --import tsx --test test/unit/document-match-customize.test.ts test/postgres/staff-booked-inflow.test.ts`.

## Filed

The caller must supply a complete authorized snapshot from one company. The test overlays an unpublished bill with example lines. The database test has no settlements. The unit test supplies a prior settlement. No bill is posted.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"P2P-MATCH-VALUES-1","base":"2bf659975cc746b08c0b9873f082efa141562c87","head":"02677d8bae9504a5d7672eadf01fcfe2d5024a96","changedPaths":["packages/canonical-model/src/index.ts","packages/canonical-model/src/posted-charge-values.ts","packages/canonical-model/src/posted-charge.ts","test/evidence/P2P-MATCH-VALUES-1.expected-red.json","test/helpers/builder-incoming-match.ts","test/helpers/match-posted-source.ts","test/helpers/staff-fresh-inflow.ts","test/unit/document-match-customize.test.ts"],"symbols":[{"path":"packages/canonical-model/src/posted-charge-values.ts","name":"matchPostedCharge"},{"path":"packages/canonical-model/src/posted-charge.ts","name":"previewPostedCharge"}]}
```
