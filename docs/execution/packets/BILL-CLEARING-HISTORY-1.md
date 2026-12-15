# BILL-CLEARING-HISTORY-1 — Deduct live settlements and restore exact shares in the receipt preview

Status: Merged in [PR #319](https://github.com/rainerp-com/2rain-greenfield/pull/319) at `432d6bca4`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49543051595).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49524216708

## Claims

An internal preview reads the unvoided settlements for each original movement together with the posted credit. The matcher deducts both stored units and stored cents.

## Decisions

Use a scoped claim and one immutable settlement per bill line. A void names its original and negates the stored split. Check the grant, posting disposition and admitted journal at commit. The stock writer remains the sole issuer and cannot back a bill.

## Slices

The [signed-in test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49513821550/job/152435292189) booked five units for CAD 20. A staged earlier bill blocked a second full charge. Two zero-cent splits still consumed units. Voids restored the exact stored shares. A partial draft changed from CAD 16 expected to CAD 15.99 after reversal. The database refused to commit the staged claims.

## Controls

Band A. [Twenty-three controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49513832782) check the live read, exact undo, posting requirement, row protection and immutability. The [storage checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49513821550/job/152435292214) used only empty disposable tables. The foreign key prevents truncating claims alone.

## Gates

Astra accepted `bf805acd2`. The architecture suite caught missing tenant recovery classifications. All eight completeness tests passed after classifying both tables by tenant. Omitting either table independently triggered the intended failure. Focused evidence ran at `577c4aed7`. The sole subsequent change was the tenant manifest. All 14 local checks, the 13 live control tests and both PostgreSQL files passed. [Both schema snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49511088600) were regenerated.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stored-charge.test.ts`.

## Filed

The historical rows were staged inside a rolled-back transaction. No bill issuer is connected. Before admitting bill origins the writer must reconcile every designated account, lock and recheck entitlements, enforce retirement and issue and reverse authorized journals.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-CLEARING-HISTORY-1","base":"d4459d02f308572718e36c3fbda30c3105b42517","head":"bf805acd2d1b23d74f0d932820d73e61b718eb1b","changedPaths":["db/migrations/0174_bill_clearing_history.sql","db/schema.snapshot.json","packages/postgres-provider/src/match-evaluation.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/BILL-CLEARING-HISTORY-1.expected-red.json","test/helpers/receipt-history.ts","test/postgres/bill-clearing-history.test.ts","test/postgres/staff-stored-charge.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/match-evaluation.ts","name":"recordMatchPreview"},{"path":"test/helpers/receipt-history.ts","name":"checkReceiptHistory"}]}
```
