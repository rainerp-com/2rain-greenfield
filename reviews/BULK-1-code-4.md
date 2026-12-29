Verdict: ACCEPT
15c6ae57c945e1d5953f66e03780cecdffe24dc9

Read: the difference ffddb33333..15c6ae57c9 alone, with git, and the code it touches. Nothing was run by me; the numbers in the record are the lane's own.

**1. The order. Nothing is done twice and nothing is left out.**
- The place of each record is fixed when the job is gathered and never changes after. The next ones are chosen by "not yet over, lowest place first", not by a mark of how far it was. So pause, restart and going on later cannot skip or repeat one.
- Several days: a later moment begins only when all of the earlier one have ended. Two who do one job at once: the row of the job is locked first, then it is looked at what the other holds. Nothing of a later moment is given out.
- Two of the same moment: beside each other. In each other's way, they are reviewed anew, as before.
- One without a moment: last. It then gets its own refusal, if any, and holds up nobody.
- One whose date a person changes meanwhile: its revision moved, so it is left and named. It is never posted at the wrong place.
- A lost answer: nothing later goes until it is known, two minutes at most; then the receipt is asked first.
- "The rest" works its places out anew. Undo turns them round, and the number stays 1 or more.
- Issues and receipts of one item: one job has one operation, so these are two jobs, and **between two jobs there is no order**. Example: receipts of 1 to 5 May go first as one job; the issue of 2 May in the second job is then refused with "A later movement of this item is in the books already". It is named and nothing wrong is booked, but the packet should say this limit beside its table.

**2. The two reasons.** Neither tells anything of a record the person may not see: a hidden slip ends with other words, and the place is in no answer to a page.
- "Left" is true when it is set. A change of role takes the old one and gives the new one in one transaction, so it does not pause a job. Small: after the person has come back, the owner still reads "no longer works in this company" until the job goes on.
- "Its review could not be read" is **not true in one case**. Slip 14 is Ready at the preview; a colleague presses Discard (the ordinary move from Ready) before its turn. The person reads "it has no lines, or somebody did this to it meanwhile". Neither happened. "Nothing was done to it" is true and the slip shows its state, so it does not block. Cure, words alone (`bulk-jobs.ts`, `BULK_SAYS.noReview`): "it has no lines, or it is no longer in the state for this."

**3. Jobs in groups, and the cost.**
- Groups: no place is given, the same records are taken in the same order, and there is no new wait between pieces.
- **The order does read more than it must.** `bulk_job_take` asks for the lowest place that is `begun` (`0400_bulk_jobs.sql`, `first_away`). The index does not know which are `begun`. When none is, the usual case with one worker, it walks all that is left of a dated job, at every take of 12. By my estimate, for 10,000 bills that is some seconds in a job of more than half an hour, so nobody is harmed. Cure: one small index on (tenant, environment, job, wave) `WHERE state='begun'`.
- The new check for people who left looks only at running jobs, by their own index.

The words and the index need no further read. Not read: the snapshot beyond the new column, and files outside this difference except where named.
