# BILL-PAYABLE-RECHECK-1 — Recheck a saved payable against locked receipt credits

Status: Merged in [PR #321](https://github.com/rainerp-com/2rain-greenfield/pull/321) at `45dbec3bc`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49604542942).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49550478692

## Claims

An internal pre-tax comparison reads a configured draft payable and locks the original credits. It reads the saved sources again after acquiring all locks. It refuses mismatched allocations and retains the price hold without writing another preview.

## Decisions

Share the saved draft reader and matcher. The internal caller provides the proposed match binding and a scoped transaction. Require the configured payable product and supplier links. Use the database allocation function independently of the TypeScript matcher. Compare movement, account and every line share.

## Slices

The [signed-in workflow](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49541061646/job/152530204707) saved two lines worth CAD 17.49. Staged earlier charges left 3.998 units and CAD 16. The shares were CAD 10.01 and CAD 5.99. The CAD 1.49 discrepancy remained on hold. Reversing the temporary charges restored the original calculation. An intervening line made the full bill exceed the remaining quantity.

## Controls

Band A. [Ten controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49541120977) cover receipt locking, no preview append, refreshed balances, allocation parity, account identity, extra credit, shifted penny, missing and duplicated shares, and hold preservation. A separate database connection checked the actual lock. Savepoints isolated the allocation changes and intervening charge.

## Gates

Astra accepted `dce984748`. All 14 local checks and the full branch matrix passed. Both focused PostgreSQL tests, 139 architecture checks, 13 live target tests and all ten controls passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stored-charge.test.ts`.

## Filed

The test installed a structured design and staged earlier charges. The trusted caller still supplies the proposed binding. Issue needs a published match, approval enforcement, journal reconciliation and an exact inverse. The existing expense refusal stays in place. No bill was issued, paid or voided.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-PAYABLE-RECHECK-1","base":"e8d771c1fb88052558d2e3535312b8a1560e3628","head":"dce984748cbec282d7347ef7063deffc3eb36408","changedPaths":["packages/postgres-provider/src/match-evaluation.ts","packages/postgres-provider/src/matched-credits.ts","packages/postgres-provider/src/stored-charge-preview.ts","test/evidence/BILL-PAYABLE-RECHECK-1.expected-red.json","test/helpers/receipt-disagreements.ts","test/helpers/receipt-history.ts","test/postgres/staff-stored-charge.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/stored-charge-preview.ts","name":"recheckStoredPayable"},{"path":"packages/postgres-provider/src/matched-credits.ts","name":"verifyMatchedCredits"}]}
```
