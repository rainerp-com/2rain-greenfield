# BILL-CLEARING-RELIEF-1 — Split the outstanding receipt credit across partial bill lines in PostgreSQL

Status: Merged in [PR #319](https://github.com/rainerp-com/2rain-greenfield/pull/319) at `432d6bca4`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49543051595).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49509919446

## Claims

The database can allocate the remaining quantity and clearing credit of one movement in ascending bill line order. The last units take the exact remainder. A line may consume remaining units after all cents are already allocated.

## Decisions

Keep integer minor units and exact decimal quantities. Integer division on a doubled numerator implements one rounding. Use the same 10000 seeded sequences and independent rational oracle that exercise the TypeScript splitter.

## Slices

The [PostgreSQL comparison](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49508606860/job/152417339238) checked all 41165 splits including those after simulated voids. Three lines took 3333, 3334 and 3333 cents. The final 0.01 units of another receipt took zero after the first 9.99 units exhausted the credit.

## Controls

Band A. [Fifteen controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49508617669) check ordering, both running balances, rounding, precision, identity, input shape and quantity limits.

## Gates

Astra accepted `d4459d02f`. All 14 local checks, all 13 unit tests and the database comparison passed. [Schema replay](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49505864561) regenerated both snapshots.

## Test it yourself

Run `node --import tsx --test test/postgres/bill-clearing-relief.test.ts`.

## Filed

Pure database arithmetic only. It neither determines which movements are eligible nor reads prior settlements, authorizes or records any posting or reversal.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-CLEARING-RELIEF-1","base":"502cb3b830c11777f7aa2b1e7d9772a35781eadc","head":"d4459d02f308572718e36c3fbda30c3105b42517","changedPaths":["db/migrations/0173_bill_clearing_relief.sql","db/schema.snapshot.json","test/architecture/expected-red-live-target.test.ts","test/evidence/BILL-CLEARING-RELIEF-1.expected-red.json","test/helpers/clearing-relief-sequences.ts","test/postgres/bill-clearing-relief.test.ts","test/unit/clearing-relief.test.ts"],"symbols":[{"path":"test/helpers/clearing-relief-sequences.ts","name":"checkReliefSequences"}]}
```
