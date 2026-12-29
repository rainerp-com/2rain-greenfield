# BULK-1: one change to many records, said once

Status: BUILT, 28 December 2026. In the local demo only; behind the real sign-in it is closed.
CI tier: pull request

**Which blocks make this, and can a company build it without us?** One general job for any record type. The AI and a company's own button on a list describe it in the same words; it names an operation of the design, so it works on a type that was made this morning. The button is the one that exists (`tickedRows`): Customize adds, changes and takes it off.

## For the owner: everything new in the database (migration `0400_bulk_jobs.sql`)

No new login, role, permission or right on a table. Two tables, which no login can read or write directly:

| Table | What is in it |
|---|---|
| `bulk_jobs` | one row for each job: whose, which company, what it does, how far it is, and what an AI said of it when it began |
| `bulk_job_records` | one row for each record of a job: the revision that was seen, old values, new values, and what became of it |

Twelve functions may be called. Eleven by the pages' login (`north_star_runtime`), each only for the signed-in person's own jobs, in a company they work in; an AI employee, an automation and a robot are refused:

| Function | What it does |
|---|---|
| `bulk_job_make` | starts a job that has no records yet and does nothing |
| `bulk_job_gather` | puts records into it, only while it is being put together |
| `bulk_job_show` | says that all are there; then it can be read and begun |
| `bulk_job_undo` | makes the job that puts another one back |
| `bulk_job_turn` | begins it once, pauses it, goes on, stops it |
| `bulk_job_take` | gives the next records to whoever works on it, each to one alone |
| `bulk_job_mark` | writes down what became of them |
| `bulk_job_look` | says how far one job is |
| `bulk_jobs_mine` | the person's own jobs that run, wait, or ended in the last day |
| `bulk_job_rows` | reads its records: examples, and what was not done |
| `bulk_job_reasons` | counts what was not done, for each reason |

One by the worker's login (`north_star_workflow_worker`): `bulk_jobs_due` says which jobs run and whose they are, and no word of what they do. Three more can be called by nobody: `bulk_job_of` (whose job is it), `bulk_job_said`, `bulk_job_kept` (what was meant and what was done never changes, also for the installer). **Its number is 0400:** the loader refuses a gap, so 0485 to 0488 are not used; it is numbered again when it lands.

## WHAT OTHERS MAY USE

`runtime.bulkJobs` (`packages/postgres-provider/src/bulk-jobs.ts`), `null` outside the local demo.

| Call | What it does |
|---|---|
| `prepare(view, company, description)` | finds the records, works out each new value, keeps all of it, changes nothing. Gives the number, five examples, what is left out and why, the amounts together |
| `begin(view, company, jobId, key, deed?)` | the one yes. The same key again begins nothing. `deed`: an AI begins it, and what it says of it; without one the history says a person did it |
| `advance(view, company, jobId, milliseconds)` | does the next pieces, as this person. Safe by several at once and after a break. The worker does it too |
| `turn(..., 'pause' \| 'goOn' \| 'stop')`, `undo`, `look`, `mine`, `records`, `reasons` | the buttons, how far it is, the lists of what was not done |

A **description** (`packages/canonical-model/src/bulk-change.ts`) is `{operationId, queryId, list, recordIds?, change, arguments?}`. `list` is the request of the list itself, so every filter a list has works. `change` is `{fieldId: {"set": value}}` or `{"work": expression}`, in the expression language of calculated fields.

- **More formulas:** a term that `parseTerm` and `evaluateDerivedField` (`line-totals.ts`) know works here at once. Nothing is to be added here. A value of a linked record is refused: a list has only the record's own values.
- **Excel in:** other values for each row are no job of this kind. For speed use `withRecordWriterChildRequest(view, run, 'once')`: it halves the time of a row and asks the rights again before each. Use `writableBulkValue` where a value that was read is written again. To go through a whole list use `afterRecordId` in the list request, not pages.

## Rules I chose

1. **What was shown is what is done.** The records are fixed at the preview, each with its revision. One that anybody changed since, for whatever reason, is left as it is and named, also when it would still fit the filter. One that no longer fits because of its own values has changed. One that no longer fits because of something else (a linked record, a new day) is done: it was shown.
2. **Many together** only for a plain edit of a record's own fields: no yes, no money, no stock, no status. Up to 50 in one transaction, at most a second long, two beside each other. All else goes one by one, three beside each other, each under its own key. What the many do not take goes one by one too, so the ordinary door says why.
3. **Rights** are read from the database again before every record, not only for each piece. Ten refusals in a row pause the job: the right is gone.
4. **The AI's limits** are asked with "many at once", the kind of the operation itself and all amounts together, which is never less than the largest one. Jobs begun by a person's own button ask no limit of the AI, and two jobs are two sums. In two currencies, or where the operation declares no amount (issuing an invoice), a limit above an amount asks: too often, never too seldom. **A limit set while the job runs stops the rest of it**: it is asked before every piece, after a pause and after a restart. One for "when nobody is there" is asked when the job begins: its records are one deed of that moment.
   A limit on a type holds for its lines, as everywhere.
   **For the join with the sum of AI-BASE-1:** a job's amount goes into it at one place, `#execute` in `packages/operations-agent/src/session.ts`, in the branch `if (step.bulk)`: `keeper.begin(facts)` hands over `amount` (all records together, `null` where it cannot be read) with `bulk: true`. Nothing else of a job is to be counted. There is no test of the sum here yet: it is still being built.
5. **An amount is looked at again** at each record's turn, by the read that the operation names. The lines of a document can change it while its own revision stays; then the record is left as it is and named. So what is done is never more than what was shown and allowed.
6. **Undo** is for changed fields. It is a job of its own, with its own preview. A status, an archive or a booking is not put back by it.
7. **The cap of twelve steps is gone.** A plan may have as many as the work needs.

## What I kept and what I changed in the work I took over

Kept: the two tables, the way pieces are taken and marked in the transaction that changes them, the AI's words for a selection, the worker. Changed, each found by a test or by reading:

- **Undo failed for every amount.** A price is read as `100.000000000000000000` and that form cannot be written. Old values, copied values and moments are now kept in the form in which they are written; tested with every kind of field a company can make.
- `10` over `10.00` counted as a change. It is none.
- The history said "the AI" also when a person pressed. The job now knows who began it.
- A leftover handed the program's database connections to everybody who had the runtime. Taken out, with the measuring script.
- It was open behind the real sign-in. It is closed there now, like the kept chats, until its own review.
- 35 ms a record, now about 7: see Speed. A list was read by page number, so 30,000 records would have taken many minutes only to look.
- Records that Undo cannot put back were left out in silence. They are named.
- A document whose amount changed by a line after the preview would have been moved on with the new amount. Now it is left.

## Speed

Measured in the cloud sandbox (4 cores), real PostgreSQL and the real gateway:

| | Aim | Quiet machine | Four test files at once |
|---|---|---|---|
| 1,000 ordinary changes | under 10 s | **7.5 s** | about 17 s |
| 3,000 ordinary changes | | 23 to 29 s | 50 s |
| preview of 3,000 | under 3 s | **1.3 s** | 1.5 s |
| one by one, a status | | 16 to 21 ms each | 32 ms each |

**Where the time went.** At first 34 ms a record: 17 of them ten questions about rights, asked one at a time. Now the rights of a record are read once, and only if the version of the policy moved since the record before. The list of queries was written out anew for each record (1.7 ms); now once. Two pieces run beside each other, because the program mostly waits. **Where it goes now:** 23 statements for each record, 11 ms in all: the change itself, its history, its event, its receipt and the checks of who is asking. Fewer would mean writing many records in one statement, past the ordinary door, so I stopped here.

## The button on a list

Under a list with a company's button over ticked rows, the bar has the same button once more: "Reprice: all 140 that match". It asks what the button asks, once for all: becomes, up or down by a percent or an amount, a date later or earlier. Then the number, examples with old and new values, what is left out and why, one yes; then how far it is, with Look again, Pause, Stop and Put it back. This person's jobs of the last day stand under the list.

**Only for buttons that change fields and are done row by row.** A button that says "all rows or none" cannot be kept for any number. A button that moves a status warns on its page of things the engine does not know yet (money held, work not billed), so all that match would be a weaker check: it stays with the ticked rows. The AI can do a status for many: a record with a warning is left out, with the words.

## Tests

On real PostgreSQL and the real gateway, with types a company made, a scripted model and invented names.

- `test/postgres/bulk-jobs.test.ts`: **both doors leave the same behind**, compared row by row over every table of the database, for a built-in type and a company's own (the only thing more is one line of the batch writer for each transaction); 3,000 records; the whole process killed at eight moments of the many together and at three of the one by one, nothing twice; two jobs over the same records; one that cannot does not stop the others; pause, go on, stop; undo with some changed since; a right taken away while it runs, and between two records of one transaction; the AI's limits set while it runs, asked again after a pause and by another process; amounts added up and looked at again; every kind of field; only what this person sees; another company untouched.
- `test/postgres/bulk-agent.test.ts`: the AI's whole way: as many calls of the model for 3 records as for 60; undo by one word; a limit that asks, with number and examples, answered no and yes; orders released; invoices issued, one of them impossible, and not a second time; three claims that together are above a limit though none is; a limit on a type and its lines; fifteen steps in one plan; the worker goes on alone.
- `test/postgres/bulk-list.test.ts`: the button by clicking, in a browser.
- `test/unit/bulk-change.test.ts`: the values and the AI's words.
- **Controls** (`test/evidence/BULK-1.expected-red.json`), each seen red for its own reason and put back: the rights of the record before; a limit after the start; a list of another company (these three by hand, with only their own part of the file); what was sent is not sent again; an amount changed by a line (these two by the official runner).

**Everything I saw red, with its cause**

- In the work I took over, never run before: nearly all of the two PostgreSQL files. The tests asked for a company on parts that belong to all, used other connections than the gateways, and one waited for itself. Behind them stood the real faults listed above.
- `ticked-button-customize` ("the design is walked once") and `merge-points-at` ("every table has an answer"): red on AI-BASE-1 alone too; that lane mended both, and they are green here since its last merge.
- `agent-run-store.test.ts` did not pass the types before AI-BASE-1 mended it.
- Mine, mended: the guard of the AI's limits found that the engine held the object that can change them; it only gets to read them now. Three refusals without a sentence. A table no undo was told of. A changed value made over while it was checked. Two shards over their time.
- Mine, mended: the list of who signs an ordinary confirmation did not know the job.
- **Cannot run here.** No Docker: `dependency-boundaries` (the three tests of the matrix guard) and `repository-hygiene` ("matrix lock and legacy-process waits"). The sandbox is root: `test-lock-observability` ("cannot record its lease", two tests).

**What ran.** On the last tree: types, all controls by name, `test/unit/agent-*` and seven of the eight files of `test/agent` (156 tests), and on PostgreSQL `bulk-agent` 9, `agent-run-worker` 22, `agent-limits-amount` 5, all green. One merge earlier (B2 touches nothing they use): `bulk-jobs` 16, `bulk-list` 4, the database picture. Three merges of AI-BASE-1 earlier (B1, B3 and B2 came after): `test/agent` (111 tests), `test/unit/agent-*`, all 54 files of architecture and the 103 unit and integration files that touch what I changed, green but for the above; what the later merges and changes touch ran again. Before that, on PostgreSQL, green: `agent-run-store`, `ai-limits-button`, `current-policy`, `record-import`, `file-import-rights`, `shared-list-names`, `role-reads`, `ticked-rows-clicks`. The other unit files were not run to their end: that is CI's.

## Test it yourself (local demo, `pnpm dev`)

1. Customize, "Add a button", a list of yours, "over the ticked rows"; "Change fields", "The others are done: each row by itself", ask for a price once.
2. Open the list, search for something, tick one row. Beside your button stands the same one for "all … that match". Press it, choose "goes up by, in percent", 5.
3. Read the number and the examples, confirm, then "Put it back".
4. Tell the assistant: "raise the price of all parts with BOLT in their name by five percent", then "undo that".

## Not proven, and what is left

- **All that match for a status**, see above: the warnings of the page have to move into the engine first. This is the next step.
- **Copying another field** is in the engine and the AI's words, not in the form of the button.
- **An AI employee** cannot begin a job: the database takes a person's own job only.
- **A step of a workflow** cannot use it yet, for the same reason: it has no person present.
- **Behind the real sign-in** it is closed. While nobody is signed in nothing says as whom it acts.
- **No real AI** used the words; only a scripted one did.
- **The text of a job stays**: old and new values are kept with the job and nothing erases them yet.
- A server that dies while it does one record by itself: another one looks that record up after two minutes.
- `fresh-tenant-full-replay-schema.snapshot.json` is made when it lands, after the number is final.
- **Reading an amount that is worked out from lines** takes one read for each record, because no list has it: a preview of thousands of such documents takes longer than the figures above. Not measured.
- **It holds AI-BASE-1 up to `ae497d6132`**: B1, B2 and B3. The sum is not in it. **For the join:** `planMay` in `run-rights.ts` has to keep `bulk`; without it a limit on "many at once" holds for no job, and `bulk-agent` turns red.
- **Shards and the migration number** are provisional.
