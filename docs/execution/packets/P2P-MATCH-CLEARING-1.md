# P2P-MATCH-CLEARING-1 — Compare charges with the open amount on each posted delivery

Status: Merged in [PR #316](https://github.com/rainerp-com/2rain-greenfield/pull/316) at `ce334a968`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49487672378).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49392280527

## Claims

Given scoped, posted facts, the shared match calculation compares a charge with its exact share of the remaining amount. It rejects excess quantity and can hold a discrepancy as small as one cent.

## Decisions

Use the existing clearing split in ascending document line ID order. Compare unit prices under the declared basis. Apply absolute limits and totals to actual relief. Bind order, delivery, movement and relief in the clearing digest. Keep the ordinary digest unchanged. Accept revision zero only with the stored matching defaults.

## Slices

All 54 focused tests passed. Three equal quantities drew 3333, 3334 and 3333 cents from 10000. Reversing the input order preserved the result. A void restored the original share. The last positive fraction could take zero money. Two movements kept separate balances. The earlier 10,000-document oracle also passed.

## Controls

Band A. All 21 new controls reproduced and restored locally. The updated p2p1-version-revision-whole control also reproduced on its own. Coverage includes the balance after each charge, sorted inputs, duplicate sources, quantity cap, source identities and revision zero.

## Gates

Astra accepted `83ca6679e`. All 14 local preflight checks passed.

## Test it yourself

Run `node --import tsx --test test/unit/{match-clearing,match-variance,clearing-relief,document-tolerance}.test.ts`.

## Filed

Pure calculation only. Its reader must provide the correct active movement, company, posted values, live settlements and applicable progress cap. Only absolute limits compare remaining cents. Price percentages still compare unit prices. No persisted decision, posting, settlement or user interface here.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"P2P-MATCH-CLEARING-1","base":"edabd385eff0ad2dde43041a980c20f99f509ece","head":"83ca6679e336120beb50b1df370d21e5bf56a536","changedPaths":["package.json","packages/canonical-model/src/match-variance.ts","test/architecture/repository-hygiene.test.ts","test/evidence/P2P-1.expected-red.json","test/evidence/P2P-MATCH-CLEARING-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/match-clearing.test.ts"],"symbols":[{"path":"packages/canonical-model/src/match-variance.ts","name":"matchClearingVariance"}]}
```
