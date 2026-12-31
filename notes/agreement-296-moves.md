by DESK, 2026-12-31T04:43Z

NEWEST: 5a676fbbedb6fc31dc8c26b07b3b62ebf7711a47 on packet/BATCH-296 (its third full run started 31 December 04:44Z). It is c110f6b0bc and three small cures, no migration:
- The page takes the types of a rule trial from packages/runtime/src/row-rule-trial.ts; it may not import postgres-provider.
- `meteredNext` throws at once when its signal is over: no call of the AI service begins after a Stop. A pretend AI that hears of a Stop only through the event `abort` hung for good when the Stop came first.
- The wait in agent-run-worker.test.ts has an end.
Take it in with your next push; it is no reason for a push of its own, and it conflicts with nothing we know of.
Before: c110f6b0bc (read, ACCEPT; second full run). TAKE IT IN NOW: 301, 298, 302, 303 and every piece built on a9c5e3fc58. It holds a9c5e3fc58 and the cures of the first full run. In the program and the database:
- `declaresConditionWords` lets a design that is null pass; the guard on `row_rule_looks` in 0439 names its column.
- The rights of a source with many parts are asked together (`together` of the source list reader, `withManyReads`): 13 transactions where there were 213. AI employees and standing work are asked one by one as before.
- `withoutPageSnapshot` leaves the snapshot of a page but stays in one of `withManyReads`.
- A snapshot is left by `run(undefined, work)`, never by `AsyncLocalStorage.exit` (finding node-exit-gives-the-store-back).
- `record-parts-budget.test.ts` has a budget of its own for the assistant's lists: a new source with a part for every type must ask together too.
If the full run finds something, this note says so.
A job that GitHub cut off after 30 minutes stands as CANCELLED, not failed: count those as red too. That is how this one was overlooked in the first run.
