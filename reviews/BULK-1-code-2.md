Verdict: REVISE
6792cf46ccf8fb26436e04709c96d3ada2e28f4e

Second read, of the packet's own changes since `e4f332c5e3`; AI-BASE-1 (`056a7c1d44`) only where a job meets the sum of a chat. Git reads only: nothing was run. B1, B2, B3 and S1 to S3 are cured for what the first read named. The cure of B1 breaks one kind of job (N1); two sentences told to people are not true (N2, N3). All three are small.

## What blocks

**N1. A job over stock slips with a cost stops at the first one.** `packages/postgres-provider/src/bulk-jobs.ts:745,1438`: the digest holds the whole input of the review. For a slip whose goods have a moving average, that input has `costDigest`, a digest of the company's WHOLE stock book, all movements of all parts (`document-stock-cost-inputs.ts:306-315`, `inventory_book_history_movements` in 0331). Each slip the job posts changes it for all the others, and so does any other stock movement in the company.
Example: Ann confirms 40 slips of 1 bolt each. Slip 1 is posted. The other 39 have the same lines, revision and customer; nearly all are left with "It was changed after the preview was made", which nobody did. "Go on with the rest" does not take them, because they are `skipped`. At `e4f332c5e3` only the revision was compared, so they went through. The new test of a stock document uses the built-in adjustment, which has no such review.
Smallest cure: leave `costDigest` and `figuresDigest` out of what is compared, as `packages/runtime/src/paired-press.ts:91` does for the same reason. The lines are compared, and the kernel still checks the cost against the review read at the record's turn. Three go beside each other, so the kernel can also refuse one because its neighbour was posted in between: take that one again, or do slips with a cost one after another.
Test: ten slips of one part with a moving average, all ten done; an eleventh with a line added, left and named.

**N2. The page of the rest does not say what it leaves out.** `apps/web/src/bulk-pages.ts:421`: "Only the records that the job before did not do." Those left as they were (`skipped`) were not done either, and are not in it. Example: 140 prices, 40 raised, 3 left because Bo changed them. Ann reads "97 records of 97 will change" and takes all 140 for done. The AI is told "exactly the records it did not do" (`packages/operations-agent/src/bulk-plan.ts:298`), which is as wrong.
Cure: one sentence with the number in both places: "3 that were left as they are stay so and are not in it."

**N3. "90 days at the most" is not true of a paused job.** `db/migrations/0400_bulk_jobs.sql:352` empties only jobs that do not run or wait, and nothing ends a paused one. Example: Bo pauses a job over 300 wages and leaves the company; old and new wages stay for years. The table for the owner (`docs/execution/packets/BULK-1.md:32`) and line 13 of the migration promise 90 days.
Cure: `bulk_jobs_due` stops a job paused for 90 days, so that its time begins to run; or the table says: "at most 90 days after it ended; a paused one keeps them until somebody stops it."

## What holds, by reading

- **B1.** Lines, amount and review input are compared after the fence, in the transaction that writes, with the record locked against whoever adds, changes or takes off a line, until commit. The sentence about goods that come or go with a finish is not in the digest; the bulk page does not show it either.
- **B2.** The rest is `open`, `alone` and `failed`, read anew, begun once (unique index). A refused record is taken along; one no longer in the list is named. I found no order in which a record is changed twice.
- **B3.** Undo and rest refuse at once while a record is held or sent, so there is no deadlock. No piece begins after a stop. A later undo takes what an earlier one did not get to. Of two undos looked at together only one begins, or the second finds the revision moved.
- **S1 to S3.** A publish puts a record back to wait; a lost answer is looked up by the key of the job; the AI hears of jobs only where they are open.
- **The owner's two functions.** Each asks for the owner's seat and membership of that company, and is held to that company. No value, search, record or label. The owner does learn that a kind of record is being changed, by whom and how many, also of a kind they may not open; the ruling allows that.
- **Limits.** A job carries `bulk`, counts whole before it begins, also when stopped, when cut into several, and again for a rest; the card says so. A yes answers only the limits its card showed, also while the job runs.
- **Controls.** The nine are aimed at the right lines, and each expected red follows from its change.

## Small, blocks nothing

- `whileItStillRests` (`write-fence.ts:56-80`) says a write tried again after a deadlock is asked again. Two writers try again without the notice: `document-stock-executor.ts:1185` and `inventory-posting-capability-executor.ts:874`. There the second try is not asked. Stock lines are checked by the kernel, so only a note on a line could slip by. Give both the notice before others use it.
- A line that belongs to a line is in the digest, but its writer locks the line and not the record, so it could still come between the look and the commit.
- The table for the owner: fourteen functions, their logins and what each does agree with the migration. Two words are missing: a chat keeps its five examples with values as long as the chat, and the history of a record keeps old and new values as it always does.

**Not read:** the merged AI-BASE-1 for itself, the database picture, the shards, the pin of what a customer is offered.
