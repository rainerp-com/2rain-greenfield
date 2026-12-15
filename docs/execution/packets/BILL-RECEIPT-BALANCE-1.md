# BILL-RECEIPT-BALANCE-1 — Lock receipt credits and check their remaining units and cents

Status: Merged in [PR #320](https://github.com/rainerp-com/2rain-greenfield/pull/320) at `b4643dd7a`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49574528677).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49531861611

## Claims

An internal bill check locks the original credits in movement order and then reads the remaining units, cents and stored clearing account. A receipt reversal that commits while the bill waits leaves no available credit.

## Decisions

Use the trusted tenant and environment. Require a complete distinct set for one company and currency. A second statement in a volatile function gets a fresh snapshot after acquiring all locks. Reject other transaction isolation levels. Keep execution private to the posting path.

## Slices

The [stock test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49527367969/job/152482452490) held the later credit, observed the real stock reversal waiting for it and observed the bill reader waiting on the reversal. The reversal committed and retired both credits. The reader refused. In the [staff workflow](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49527367969/job/152482452231), staged earlier lines left 3.998 units and CAD 16. The final allocation took CAD 16. Voiding the earlier lines restored five units and CAD 20.

## Controls

Band A. [Nineteen controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49527376809) cover private access, isolation, lock strength and order, retirement, original account, scope and completeness, exact live balances and invalid residuals.

## Gates

Astra accepted `e8d771c1f`. The first descending order control survived. Following Astra review the test now probes the lower credit separately while the higher credit is busy. The focused tests and controls ran at `d419cc85e`. Only the shard assignment changed afterward. The stock test took 66 seconds in the initial run. Its 90 second estimate fits shard 86. All 14 local checks, 13 live target checks and both PostgreSQL files passed. [Both snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49523904424) were regenerated.

## Test it yourself

Run `node --import tsx --test test/postgres/bill-receipt-balance.test.ts`.

## Filed

The credit reader accepts resolved movement IDs. Release binding, line matching, account reconciliation and authorized journal posting still belong to the bill writer. The test raced a real stock reversal against this internal reader. It did not post or void a bill.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-RECEIPT-BALANCE-1","base":"8ad050498bedee254b63f105d1982ad58d135c84","head":"e8d771c1fb88052558d2e3535312b8a1560e3628","changedPaths":["db/migrations/0176_bill_lock_receipts.sql","db/schema.snapshot.json","test/architecture/expected-red-live-target.test.ts","test/evidence/BILL-RECEIPT-BALANCE-1.expected-red.json","test/helpers/receipt-history.ts","test/postgres/bill-receipt-balance.test.ts"],"symbols":[{"path":"test/helpers/receipt-history.ts","name":"checkReceiptHistory"},{"path":"test/postgres/bill-receipt-balance.test.ts","name":"waitForBlock"}]}
```
