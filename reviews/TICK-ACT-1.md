Verdict: REVISE
f3e4643c3c5bc4e500cde3cdf50bec37e817ad3d

Design read of `docs/execution/packets/TICK-ACT-1.md` against the code of the base (`payment-run.ts`, `record-writer-transaction.ts`, `step-locks.ts`, `entry-plan.ts`, `linked-step.ts`). Reading only; nothing was run or timed.
Right and to be kept: one block on any list, the action from the catalogue, a review that is the press itself taken back, a digest over every figure told, all or each, limits in words. Contract points 2 and 3 are overtaken by notes 9 to 11 of BATCH-283-NOTES.md: no `tick-engine.ts` with a registry of its own; the runner calls the one engine half. The points below say what that half and this runner still need. Slice 1 (design member, form, reader) and the bar may go on.

## Blocking

**1. The order of locks is not in the design, and row after row is a circle.** Two people tick the same two bills in opposite order: each holds one and waits for the other. Worse where entries are written: after the plan of the entries nothing may be waited for (`entry-plan.ts`), so an engine that takes its locks inside its own turn cannot be run twice in one commit. Pay several bills does it by hand today: the suppliers' keys sorted, all rows in one order, read again, drafts, ONE plan for all entries, then the postings.
Cure: before anything is written the engine half says what it will take for a thing (keys, records, entries). For "all", the runner puts all rows together: keys by `billKeyOrder` and their text, then rows by `lockStepRecords` (ADR-0094 point 9: line, company, header, new lines), then reads again, then one `planJournalEntries` for the whole, then the runs. An entry that cannot say it beforehand is offered with "each" only. BUTTON-ACTS-1 owns the half: ask for this part now. Test: two people, the same rows in opposite order, one result and no deadlock.

**2. "The same form twice" for "each", and for groups.** "Every step's key comes from the form's key" is right, but from what else? `payment-run.ts` counts by position ("payment 0", "payment 1") and takes the number made as the first N. That holds only for all or none.
Example: groups A, B, C, each by itself. A is paid, the answer is lost, the form is sent again. The open bills are read again, B is now first, finds the receipt of position 0, and the page says B is paid. It is not.
Cure: the key is the form's key and the group's own identity (company, link value, currency; or the row's ID), never its place. For each group in this order: right, receipt, digest, run. A form sent again says for each group "done before", "done now" or "not done, because"; it goes on with the rest under the same yes only where that group's digest is still equal. The same key with other rows or answers is refused.

**3. "Each by itself": what was read and what then happens.** The rehearsal is one transaction without savepoints (`WriterAttempt.whole`), so one refused group ends the review of all; and a group changes the figures of the next.
Examples: two slips want 5 of the 6 filters there are: each alone can go, not both. Two invoices would read J-0101 and J-0102; the first is refused at the press, the second becomes J-0101 and is refused as "changed", though nothing that matters changed.
Cure: for "each", every group is rehearsed by itself and the review says "each is worked out by itself; what one uses up, the next no longer has". A number that is given at the press is told as "gets its number at the press" and is not in the digest; everything else is. A group whose figures moved because of an earlier one is named and asked again, never done with other figures.

**4. Rows of two companies.** A list may show several companies at once (`nonEmptySet` scopes). The contract puts rows together by link and currency, and the digest names ONE company.
Example: supplier A has a bill of 100.00 in the shop and one of 50.00 in the rental company: one payment of 150.00 is wrong in both books.
Cure: the company is always part of the group; rights, day, accounts and locks are those of the row's company. With "all" over several companies, the lower company ID first, or refuse in words: "Tick rows of one company".

**5. `settle` pays, and the catalogue promises that nothing in it does.** The admission rule at the top of `step-catalog.ts` says "Nothing here pays, refunds, banks or sends". The same entries are read by steps of another action, company rules (`proposable`), automations and IMPORT-BOOKS-1 (`rowStepsOf`).
Example: a company makes "Close job" with the step "settle": a payment goes out behind a button that says something else.
Cure: `settle` can be started by a person's own yes on this block and by nothing else: `step: no` with its reason, never `proposable`, not in `rowStepsOf`. The admission rule is written again to say so, with a unit test over all entries that pay or send. An entry that sends (reminders) is "each" only and is put into the outbox once under the group's key.

**6. Pay several bills would pay less than today.** The record decides: one list, one record type, so one press pays bills of one type; "the hand-made page mixed bill types". The brief: what the block cannot carry over is named and the block WIDENED, never dropped.
Example: a supplier's bill of 100.00 and its freight bill of 50.00, two types: today one payment of 150.00, then two payments and two entries.
Cure: rows of a source of `engine-sources.ts` whose rows stand for records of several types ("open bills", declared by the open-item engine, the one that "What we owe" needs too). Slice 5 waits for that source; the present page stays until then. Its contract commit bbedd49c96 is there.

**7. What one yes covers.** Said: company, action, answers, revisions, figures. Missing: the design of the button (its revision and the entry's contract), so that a button that changed from "each" to "all", or got another field to ask, between review and press is noticed; the rows left out and why; what follows by itself (followers, automations); an act that needs an approval (`linkableMove.needsApproval`), which has to read "asks for approval" or be left out with the reason, not fail at the press.
Rows a person may not act on: a posted ID that is not his is answered like one that does not exist, without its name or its reason, and no count says there was one.

**8. Offers and compile cost.** `linkableAction` and `linkableMove` look through all operations and all stage machines for ONE operation. Asked for each operation of each list at every change, that is the square of the design (90 s limit; the fault of batch 278).
Cure: one walk that gives for each record type its ticked actions; Customize, the check at a change, the compiler and the assistant read that. The test counts the walks with 100 types. On a page: the rights are asked once for each action and company, the stage and own records in the list's own statement, not once for each row.

## Owed in the record (no second round)
- One shape with BUTTON-ACTS-1 for title, button, yes, asks (words, order, starting value) and place; "once for all or in each row" is the only thing this block adds. Say what a list with both a button and a ticked action looks like.
- Note 6, with a slice each: the presses of Ready to bill and of Journals that repeat, both pages of approvals (a reason in each row; never the person's own request; "each"), "Use these dates". The contract carries them once a row of a source can be ticked.
- RULE ZERO 11: a made-up record type, named nowhere in the code, with a move and with an engine's entry, both ways, by clicking. The repair shop alone is not that.
- Time: 10 groups of up to 30 s cannot be one answer of the server. Use the "place to go on from" of the engine half (note 9), under the same yes and the same keys.
- A review holds the locks of all rows for up to 15 s: measure with 50 rows what somebody else waits, and lower the limit if it is felt.

## Answers to the six questions
General: yes, after note 9. Intercompany acts and hand-made pages: with points 1, 4 and 6. Safety: points 1 to 5 and 7. Compile cost: point 8. Made-up type: owed. Overlap: BUTTON-ACTS-1 (one half, one shape of asks), SMART-LIST-1 (rows by `rowIds` and their version, its points 1 and 4), IMPORT-BOOKS-1 (its `row-step-runner.ts` is taken over by this runner, with the key rule of point 2).

## Filed
- The brief's figures (150.00 and 25.00, bank -175.00; 100.00 left waiting) are not in the record yet; add one case with two companies and one with two bill types.
- 50 rows and 10 payments are today's limits (`MOST_BILLS`, `MOST_PAYMENTS`): nothing is lost there.
