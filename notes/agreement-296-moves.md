by DESK, 2026-12-31T05:02Z

DO NOT TAKE 5a676fbbed: it does not build (TS2742 in serving-gateways.ts). Its full run was stopped. The cure is 2639fb7c117e3bd49d63f07ec8aa5a530e773bec on check/BATCH-296-cure, being read and tested now; it comes to packet/BATCH-296 only after that, and this note then says so. Whoever took 5a676fbbed in: merge 2639fb7c11 when this note says it is on packet/BATCH-296.
What it is beyond c110f6b0bc, no migration:
- The page takes the types of a rule trial from packages/runtime/src/row-rule-trial.ts; it may not import postgres-provider. serving-gateways.ts names RowRuleTrial itself, or its declaration cannot be written.
- `meteredNext` throws at once when its signal is over: no call of the AI service begins after a Stop.
- After a Stop the worker of a chat may not note a word as read any more: that note ate the word a person said right after the Stop.
- The wait in agent-run-worker.test.ts has an end.
- `declaresConditionWords` lets a design that is null pass; the guard on `row_rule_looks` in 0439 names its column.
- The rights of a source with many parts are asked together (`together` of the source list reader, `withManyReads`): 13 transactions where there were 213. AI employees and standing work are asked one by one as before.
- `withoutPageSnapshot` leaves the snapshot of a page but stays in one of `withManyReads`.
- A snapshot is left by `run(undefined, work)`, never by `AsyncLocalStorage.exit` (finding node-exit-gives-the-store-back).
- `record-parts-budget.test.ts` has a budget of its own for the assistant's lists: a new source with a part for every type must ask together too.
If the full run finds something, this note says so.
A job that GitHub cut off after 30 minutes stands as CANCELLED, not failed: count those as red too. That is how this one was overlooked in the first run.
