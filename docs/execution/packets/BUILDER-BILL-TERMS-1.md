# BUILDER-BILL-TERMS-1 — Compare a saved payable using the installed receipt and bill roles

Status: Merged in [PR #322](https://github.com/rainerp-com/2rain-greenfield/pull/322) at `fe2d9131d`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49627764444).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49581813701

## Claims

A signed-in reader can see the saved receipt, order and supplier bill prices when the source references and unit rate are unambiguous. A separate locked check now derives the comparison from the active definitions and two explicit order roles.

## Decisions

Share the validated charge columns between an ordinary editable charge and a payable. Keep the ordinary charge path closed to any issue lifecycle. Verify the payable against its original stock posting links, amount field, supplier, line parent and issue operation. Keep display reads subject to the existing record and field grants. The locked check cannot take a different rule from the caller.

## Slices

The [signed-in workflow](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49580176708/job/152669252210) opened the published draft and showed CAD 4 per unit on the receipt. The internal comparison assigned CAD 20 to the correct line. The [history test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49580176708/job/152669252201) preserved the price hold, credit locks and exact allocation checks.

## Controls

Band A. [Seven controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49579621758) cover comparison identity, tolerance, decision permission, explicit rate, display, ambiguity and refusal to substitute a supplied rule. The old editable-charge checks continue to run.

## Gates

Astra accepted `b700a7747`. All 14 local checks, 17 focused unit tests, both PostgreSQL files, the seven controls and the full branch matrix passed.

## Test it yourself

Run `node --import tsx --test test/unit/document-match-customize.test.ts`.

## Filed

The internal caller still chooses the order rate field and supplier relation. The price display does not authorize issue, record a match or reserve a quantity. Publish the two choices before enabling a clearing claim. A live supplier payment and reversal are still open.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-BILL-TERMS-1","base":"ea6606267ae66cc6decde4ef951f3c1b5271021c","head":"b700a7747eff9ec86e4194aa0553a2501df0e5c1","changedPaths":["packages/customization/src/editable-charge.ts","packages/customization/src/index.ts","packages/postgres-provider/src/stored-charge-preview.ts","test/evidence/BUILDER-BILL-TERMS-1.expected-red.json","test/helpers/receipt-history.ts","test/postgres/staff-receipt-payable.test.ts","test/unit/document-match-customize.test.ts"],"symbols":[{"path":"packages/customization/src/editable-charge.ts","name":"receiptPayableTerms"},{"path":"packages/postgres-provider/src/stored-charge-preview.ts","name":"resolveComparison"}]}
```
