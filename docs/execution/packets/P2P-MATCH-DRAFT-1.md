# P2P-MATCH-DRAFT-1 — Read a saved charge draft against its original posted stock

Status: Merged in [PR #316](https://github.com/rainerp-com/2rain-greenfield/pull/316) at `ce334a968`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49487672378).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49445833087

## Claims

An internal preview loads a saved draft, its current lines and the linked order and receipt from the installed release. The calculation uses posted cost and quantity. A revision mismatch or a receipt from another order prevents the preview.

## Decisions

Lock the selected header before following the line relationships. Resolve storage through the active projection. Use the existing posted source reader, limits and immutable evaluation history. The separate database suite gives the staff scenario its own time budget.

## Slices

In the [staff database case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49443031582), five units ordered at CAD 7 and received at CAD 4 produced a CAD 5 difference on the CAD 25 saved charge. Editing the price to CAD 4 matched the receipt. An extra unit was refused. The original and edited results remained in history. A separate draft referencing the wrong order failed and the ledger stayed unchanged.

## Controls

Band A. [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49443158894) cover the active release, scoped membership, company, revision, subject, roles, complete lines, receipt origin and amounts. The state and concurrent writer guards were inspected by Astra.

## Gates

Astra accepted `d86190d87`. All 14 preflight checks passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stored-charge.test.ts`.

## Filed

The test supplies the linked bill design at installation and withholds issue and void permissions. Staff save the records. A privileged internal transaction previews a proposed rule against gross posted receipts. This does not publish the design through Customize or authorize issue. Later issue must revalidate the rule, approval, live claims and reversal under lock.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"P2P-MATCH-DRAFT-1","base":"8a5510e367820769cf1fd7bf64896c84284c5392","head":"d86190d87d4870f73afc47acb6ad3e421a4fd05b","changedPaths":[".github/workflows/ci.yml","package.json","packages/postgres-provider/src/open-item-capability-executor.ts","packages/postgres-provider/src/stored-charge-preview.ts","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/evidence/P2P-MATCH-DRAFT-1.expected-red.json","test/helpers/builder-incoming-match.ts","test/helpers/reachability-producers.ts","test/helpers/staff-browser-fixture.ts","test/helpers/staff-stored-charge.ts","test/helpers/staff-stored-receipt.ts","test/postgres/staff-stored-charge.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/stored-charge-preview.ts","name":"recordStoredChargePreview"}]}
```
