Verdict: REVISE
e4f332c5e310165a1127f47b6b1199ad36b637a7

Read by git only: the diff `5788d41fda..e4f332c5e3`. Nothing was run. All names and numbers are invented.
The engine, the rights and the migration are sound. Three faults block; each has a small cure.

## Blocking

**B1. A document whose lines changed after the preview is still issued, with the new lines.**
`packages/postgres-provider/src/bulk-jobs.ts:1093-1103` (and `amountOf`, `:1068`).
- An operation that issues (invoice, stock document) declares no `approval.amount`, so `#sameAmount` is never asked. The job makes a fresh review, compares only `expectedRevision`, and signs that fresh review itself.
- The lines of a document can change while its own revision stays (`posting-kernel-guarantees.md`: "Lines can change without advancing the header revision"). The review carries `total` and `lineSetDigest`; the job reads neither.
- Example: the assistant is told "issue the 40 draft invoices", and Omar says yes at 900.00 for INV-2041. Before its turn Priya adds a line of 4,000.00. INV-2041 is issued and booked at 4,900.00, and the job says "done". Undo cannot put it back.
- For ONE invoice the AI's ordinary way refuses exactly this (`session.ts`, `#freshGrant`: "What this books changed after the plan was made, so it did not run").
- The record promises the opposite: rule 1 ("One that anybody changed since, for whatever reason, is left") and rule 5 ("never more than what was shown").
- The same hole, without booking: any status move of a document with lines whose operation declares no amount.
- Smallest cure: in `prepare`, for operations with a review, read it (`rendered = false`) and keep a digest of `review.input` in the record's `before`. At its turn compare, and leave the record as "changed". `review.money` then also gives the amount for the limits and the preview. For moves without a review: keep a digest of the lines, or refuse the job when the type has lines. Test: a line added to an invoice between preview and turn.

**B2. The program tells people to do a thing twice.**
`apps/web/src/bulk-pages.ts:427`, `packages/operations-agent/src/bulk-plan.ts:285` and `:287`.
- A job pauses with `changed` when the definition of its operation changed (`bulk-jobs.ts:806`), for example because somebody published a new field on that type. The page then says "Stop it and begin again for the rest"; the AI is told "plan it again for the rest", and for a limit "plan the rest again".
- There is no way to say "the rest". The button takes all that match, and the AI is never given the ids that are still open. What was done has its new value and matches again.
- Example: "Reprice, up 10 percent" over 3,000 parts; at 1,900 Priya publishes a field. Omar does what the page says. The new preview reads "3,000 of 3,000 will change" and is right about that; 1,900 parts end at plus 21 percent.
- Smallest cure: the words. "Stop it, put back what was done, and begin again", and for the AI the same, with "what was done would be changed a second time". Better, later: a job made of the open records of another job; the engine has their ids.

**B3. "Put it back" pressed right after "Stop" can leave records changed, silently and for good.**
`db/migrations/0400_bulk_jobs.sql:148-164` with `:184-193`.
- `bulk_job_undo` refuses while a record is `begun`, which covers the one by one. The many together never become `begun`: they stay `open` under a row lock until their transaction ends. Stop does not wait for it, and undo does not look.
- Example: 1,950 of 3,000 are done and a piece of 50 is under way in the worker. Omar presses Stop, then "Put it back". The undo takes 1,950. A moment later the 50 commit. The undo ends as "finished"; 50 parts keep the raised price. `bulk_jobs_one_undo` then refuses every further undo with "being put back already".
- The window is short (about half a second, longer when the server is busy or a record waits for a lock), but it is where somebody who saw a mistake presses fast, and nothing ever tells them.
- Smallest cure, inside `bulk_job_undo`: count the `open` records, count those that `FOR UPDATE SKIP LOCKED` gives, and raise `bulk.state` when the two differ. Do not simply wait for them: undo holds the job's row, which the piece needs to mark, so both would stand still. Test: stop and undo while a piece is held open.

## Small (none blocks)

- S1. **A publish while a job runs costs records.** `advance` keeps the design it began with, for 1 to 2 seconds or longer. The write fence refuses each write (`MODULE_WRITE_RELEASE_MOVED`, "safe to retry"), and `refusalOf` marks it `failed` for good. Tens of records can end as "Not possible". They are named. Cure: mark such a one `alone` again and end the turn.
- S2. **After `begin`, a fault that is not a lost connection is told to the AI as "failed"** (`session.ts:3832-3870`), while the worker does the job to its end. The AI may plan it again, and B2 follows. The same when the server is killed in those first ten seconds and the release changes, or the person presses Stop, before it is back: the look-up asks for an operation's receipt, and a job has none. Cure: once `begin` answered, a fault is "it runs on"; the look-up asks for the job by its `start_key`.
- S3. **The AI's instructions are the same where jobs are closed.** `tools.ts` tells every AI to plan many records with a selection and "never plan them one by one". Behind the real sign-in that answers "not open here". Say it only where `bulkJobs` is there. The limit of twelve steps is gone there too.
- S4. Between `#sameAmount` and the write a line can still come (milliseconds, no lock). "Never more than what was shown" is a little too strong, also after B1.
- S5. When a right is gone, 10 to about 24 records become `failed` before the job pauses. "Go on" after the right is back does not try them again.
- S6. A job that is stopped while a server died in a single record stays `begun` for ever, so it can never be put back.
- S7. Jobs of a person who left stay `running`. `bulk_jobs_due` gives the oldest 100 only; a hundred of those would keep all newer jobs from the worker.
- S8. The preview of an undo shows five old and new values as the job kept them, also when the field was hidden from this person since. They could read those values at that time; nothing newer comes out.
- S9. `why` falls back to the raw text of a fault (`bulk-jobs.ts:1207`): programmer's words on a page.
- S10. The AI may say `goOn` for a job that a person paused. It gives no new right, but the pause was the person's.

## The table for the owner, corrected in plain words

Two new tables. No login can read or write them directly. No new login, role, permission or right on a table.

| Table | What is really in it |
|---|---|
| `bulk_jobs` | one row for each job: whose, which company, the operation, the search and filters, the ticked records, the new values or the sum they come from, how far it is, why it waits, and what an AI said when it began |
| `bulk_job_records` | one row for each record: its name, the revision seen, old values, new values, for some the amount of the document, what became of it and why. **Kept without an end. Nobody but that person can read it, the owner neither. Nothing erases it yet** |

Twelve functions can be called, eleven by the pages and one by the worker:

| Function | In plain words |
|---|---|
| `bulk_job_make`, `bulk_job_gather`, `bulk_job_show` | puts a job together; it changes nothing yet |
| `bulk_job_turn` | the one yes (the same yes twice counts once), pause, go on, stop |
| `bulk_job_take`, `bulk_job_mark` | gives out the next records, and writes down what became of them |
| `bulk_job_undo` | makes the job that puts another one back. **Today it can miss up to 100 records that were being done at that moment (B3)** |
| `bulk_job_look`, `bulk_jobs_mine`, `bulk_job_rows`, `bulk_job_reasons` | how far it is, my jobs, examples and what was not done, counted reasons |
| `bulk_jobs_due` (worker only) | which jobs run, whose, in which company; not what they do |

To add: they write down a job, they never change a business record. That is done by the ordinary door, as that person. Nobody else, the owner included, can see or stop a person's job; taking the right away pauses it. Two sentences of the record are not true yet: "One that anybody changed since, for whatever reason, is left" (B1) and that undo puts back all that was done (B3).

## Answers in order

1. **Many together.** Each record goes through `operations.invoke`, the ordinary door, with its own request, key and savepoint, as an import does; so rules, uniqueness, totals, followers, history, events, revision, hidden fields and own-records-only are the door's own. Only a plain edit qualifies (`mayGoTogether`: `updateRecordEffect`, tier o0, no confirmation, compare-and-increment, a patch). All else has `together = false`, and `bulk_job_take` refuses it to the many: really one by one. Moves with linked steps, bookings, sends and openings are refused whole. The test over every table covers one built-in type and one company type without a workflow, parent total, follower or own-code rule; for those the proof is the shared code, not a test.
2. **Rights.** True in effect. The version is asked before every record; the rights are read again when it moved. What is taken over is roles, memberships and grants, and all three tables have a row trigger that raises the version (0025, 0033). A seat, a company or an account's end counts through them. Hidden fields and own-records-only belong to the release, not to the version: the write fence refuses a write under an old release. I found no change of a right that moves nothing. An AI employee, unattended work and a narrowed right never use the shared read.
3. **Changed since.** By its own revision: safe, also inside a piece, because the door compares under its lock. By a line: only where the operation declares an amount (S4), else not at all (B1).
4. **Once only.** Two workers, page and worker, a crash between change and mark, the same yes twice, pause, go on, undo twice, undo after a change by somebody else: sound. Change and mark are one transaction; the single ones have a key and a receipt. Not sound: undo beside a piece under way (B3).
5. **The AI's limits.** One amount for all, asked at the start and before every round, also after a pause and a restart. Cut into several jobs: not caught today, and the record says so; the sum of AI-BASE-1 has to. An AI employee, a workflow step and a robot are refused in the database (`agent_caller`). A text in a record cannot give a yes: where a limit asks, the host waits for the person. Where a company set no limit, nothing asks; that is the owner's decision, not this piece.
6. **Who sees it.** The person alone, in that company, while they are a member. Not the owner, not another company. A hidden field is never read into a job, and counts do not tell it. See S8.
7. **Migration.** Every definer has `search_path = pg_catalog, pg_temp`; PUBLIC is revoked; tenant, environment, company and person are asked inside, once for all in `bulk_job_of`. Row security is forced. `bulk_jobs_due` checks the login itself. No older object is changed; the snapshot only grows. Fault: B3.
8. **Load.** At most 50 records or about 1 second in one transaction, two beside each other, two jobs in the worker. Records are taken in order of their ids; a deadlock sends a record to go alone. An ordinary person may wait about a second for a record in a piece. A preview holds one connection and one snapshot for its whole length: fine for plain lists, long for documents whose amount is read one by one. The speeds were not checked by me.
9. **Real sign-in.** `bulkJobs` is `null` there; page, button and worker are absent. Nothing opens. What changes: the AI's instructions and its step limit (S3).
10. **Rule zero.** Kept. No type, page or trade is named; it works on a type made this morning, and the tests use such types. The button is the general one over ticked rows.
11. **Tests.** Nothing weakened, no time limit raised; the lists that grew say why. The five controls hit the lines they name. Missing: a line on an issued document (B1), an undo beside a running piece (B3).

## For the join

- **Numbers:** 0398 to 0403 are taken in batch 286, and AI-BASE-1 has its own 0398 and 0399. This one comes after both and calls `agent_caller` and `agent_may_lock` of AI-BASE-1. The comments that say "migration 0400", the snapshot and the control on that file move along.
- **AI-BASE-1:** its newer head puts the question into `planMay`, counted by the size of the plan. The mark `bulk` of a job must go into it; else a limit on "many at once" no longer finds a job, and no text conflict says so. The sum: count a job once, at its begin, and not again after a restart. Jobs without an amount must count as "not known". The branch `if (step.bulk)` asks only the keeper; a session that has `limits` and no keeper needs the same question there.
- **Batch 286:** `current-policy.ts` changed in the same place (ticks for a press, `pressCompanyIds`); keep the branch of the shared rights and hand it the tick. The list request there no longer has `sending`; `afterRecordId` must stay in the parser, the digest and the refusals. `tick-actions` has new kinds that open a page or name an act: `bulkable` must still take only `setField`.
- **LINES-AT-ONCE-1:** the heaviest overlap (`session.ts`, `tools.ts`, `record-writer-transaction.ts`, `current-policy.ts`, `tick-actions.ts`, `surface-runtime.ts`). It makes changes to lines more frequent, so B1 matters more.
- **CHAT-BLOCK-1:** only wiring overlaps (`surface-runtime.ts`, the registry, the composition root).
- Run after the join: the three files of this piece, `current-policy`, `agent-limits-amount`, the ticked rows by clicking, and the five controls.

## Not read

AI-BASE-1 itself except where this piece calls it; the schema snapshot beyond "nothing removed"; the numbers of the CI shards; the browser and the speeds; `bulk-change.test.ts`; the inside of the ordinary write door beyond its rights, its fence and its child requests; the code of the three other branches beyond the files that overlap. No test was run, so every "sound" above is from reading.
