# BUILDER-ISSUE-LIST-1 — Trace a signed-in outgoing plan through issue, close and return

Status: Merged in [PR #296](https://github.com/rainerp-com/2rain-greenfield/pull/296) at `27f8f4757`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49195903799).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49184811533

## Claims

A signed-in author can publish a demand plan with a separate stock action. At this revision the plan stayed committed until closed. A confirmed return restored the original stock. [The subsequent change](BUILDER-STOCK-REMAINDER-1.md) clears fulfilled demand automatically on newly published plans.

## Decisions

Keep both existing progress plans and add a third, separately approved plan. Read the live list for the selected item around each confirmed movement. Check on-hand balances, the original issue and its reversal separately in storage.

## Slices

The [staff test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49180659851/job/151292530327) showed 17 committed against 20 on hand and projected 3. After issue, 3 remained and the projection was −14. Closing the plan set commitment to zero and projected 3. Returning the original slip restored 20 and projected 20.

## Controls

Removing the stock action at save or submission fails. The exact issue roles and links are checked in review. The list must contain the selected item and numeric totals. Stock movements must reverse by the original movement ID.

## Gates

Astra accepted `b16bedadb`. TypeScript, lint and the focused PostgreSQL test passed. The new journey took 464 seconds in the hosted test and runs on dedicated shard 88.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-planning.test.ts`.

## Filed

The temporary negative projection is a real limitation. Operators must close the plan separately after issue. The test uses explicit grants and staff gateway calls for stock actions and does not bill the order.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-ISSUE-LIST-1","base":"864c644143734ffbe65f01d1ab58d90fdd6d3065","head":"b16bedadb0d8acad150a0ddc1bcb4d0c174f0949","changedPaths":["test/helpers/staff-document-stock.ts","test/postgres/staff-stock-planning.test.ts"],"symbols":[{"path":"test/helpers/staff-document-stock.ts","name":"issueFromStaffDocument"}]}
```
