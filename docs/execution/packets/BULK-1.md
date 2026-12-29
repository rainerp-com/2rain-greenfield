# BULK-1: one change to many records, said once

Status: BUILDING, 28 December 2026. Engine, fields, one-by-one operations, undo and the AI's door are built; the button on lists is being built.
CI tier: pull request

**Which blocks make this, and can a company build it without us?** One general job for any record type. The AI and a company's own button on a list describe it the same way; it names an operation of the design, so it works on a type that was made this morning.

## WHAT OTHERS MAY USE

`runtime.bulkJobs` (`packages/postgres-provider/src/bulk-jobs.ts`), `null` outside the local demo.

| Call | What it does |
|---|---|
| `prepare(view, company, description)` | finds the records, works out each new value, keeps all of it, changes nothing. Gives the number, five examples, what is left out and why, the amounts together |
| `begin(view, company, jobId, key, deed?)` | the one yes. The same key again begins nothing. `deed`: an AI begins it |
| `advance(view, company, jobId, milliseconds)` | does the next pieces, as this person. Safe by several at once and after a break. The worker does it too |
| `turn(..., 'pause' \| 'goOn' \| 'stop')`, `undo`, `look`, `mine`, `records`, `reasons` | the buttons, how far it is, the lists of what was not done |

A **description** (`packages/canonical-model/src/bulk-change.ts`) is `{operationId, queryId, list, recordIds?, change, arguments?}`. `list` is the request of the list itself, so every filter a list has works. `change` is `{fieldId: {"set": value}}` or `{"work": expression}`: the expression language of calculated fields, nothing new. **More formulas:** a term that `parseTerm` and `evaluateDerivedField` (`line-totals.ts`) know works here at once. **Excel in:** different values for each row are no job of this kind; use `withRecordWriterChildRequest(view, run, 'once')` for speed, and `writableBulkValue` where a value that was read is written again. For a whole list use `afterRecordId` in the list request, not pages.
