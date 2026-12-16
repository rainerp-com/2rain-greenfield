# BILL-STAGE-ISSUE-1 — Stage the exact receipt shares of a reviewed stock bill

Status: Merged in [PR #325](https://github.com/rainerp-com/2rain-greenfield/pull/325) at `3527a3fb3`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49722950834).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49710898717

## Claims

In a private database transaction a fresh claim can stage two reviewed bill lines against one receipt. Repeating the claim fails. The database requires a journal before the staged claim can commit.

## Decisions

Read each allocation from the locked draft. Check its identity, quantity, cost, original entry and clearing account against the review. Verify the total debit and line count. Keep the function private. The caller must provide the approval, locks and journal.

## Slices

The [database test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49667760169/job/152983452332) measured CAD 8 and CAD 12 on two and three units, zero units and cents remaining, refusal of a repeated claim and refusal without a journal. Rolling back removed both allocations and restored the full receipt.

## Controls

Band A. [Thirteen controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49667771510) cover the private entry point, bill identity, version, lines and original movement, accounting terms, totals and persisted allocations.

## Gates

Astra accepted `ca4d85422`. The [snapshot run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49667500328) matched both generated snapshots. All 14 local checks, three hosted PostgreSQL cases, thirteen controls and the full branch matrix passed.

Astra accepted the combined changes at `e9436291b`. The [signed-in receipt test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49706057077/job/153114952650) and all 26 tests for [document matching](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49706057077/job/153114952715) and [refund definitions](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49706057077/job/153114952717) passed together. Both the [original bill checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49699143683) and the [combined checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49710898717) passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts`.

## Filed

This test exercises the private SQL function in migration 0179. Staff cannot invoke it. The integrated issuer, accounting approval, posting and reversal remain open.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-STAGE-ISSUE-1","base":"75a91f28c2b1c43dc9708cd7dc047a540b658286","head":"ca4d854228d8a0a99ed8f79a4d821c984c530910","changedPaths":["db/migrations/0179_bill_stage_issue_splits.sql","db/schema.snapshot.json","test/architecture/expected-red-live-target.test.ts","test/evidence/BILL-STAGE-ISSUE-1.expected-red.json","test/postgres/staff-receipt-payable.test.ts"],"symbols":[]}
```
