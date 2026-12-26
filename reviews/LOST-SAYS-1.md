Verdict: REVISE
bc0f5b7e2d9734439e1d6781f4bb56e0a94a80b5
Read as `git diff 396cceaa4 bc0f5b7e2`, with its callers at bc0f5b7e2. By reading only: no test was run. The gates still have to pass.

No money, stock, booking or right is wrong. Two of the new sentences state a fact that can be false, and saying what really happened is what this piece is for. Both cures are small; the next read is of these two only.

## Blocking
**B1. "Loader 2 is “Lost” since then", when it is not lost any more.** `packages/postgres-provider/src/press-told.ts` (`changedSince`, `movedWith`), `apps/web/src/press-told.ts` (`meanwhileWords`).
- Scenario: Ann and Ben both have "Report lost" open. Ben confirms at 10:00 and takes it back at 10:05. Ann confirms at 10:10. Her record has a newer revision, so she is refused, rightly.
- `changedSince` looks among the last 20 changes for the last "Report lost" and finds the one of 10:00. Its later undo is in the same rows and is not looked at. The stage told is the one that press led to, not the one the machine has.
- Ann reads: "Ben did “Report lost” here already, on ... Loader 2 is “Lost” since then. It was done once; your own press did nothing." In truth the loader is available, the hire is open and the invoice is void. She leaves it, and the loss stays unreported and unbilled.
- Cure: say "is ... since then" only where the record still has that stage, read under the reader's own right. Where a later change of the pressed record took that press back or moved it on, tell that last change instead of "done already". Test: report, undo, then the second person's old yes; once for a loss, once for a finished job.

**B2. "It was taken back since", about a press that stands.** `packages/postgres-provider/src/press-steps.ts`, `carriedOut` (query `back`).
- It takes the first undo after the press that is sent again. An undo takes back the LAST press of the action (`lastPress`, `ORDER BY d.revision DESC LIMIT 1`), so that undo may belong to another press.
- Scenario: "Finish job" bills 250.00 (first request). A plain action of the design, "Reopen", leads back without undoing anything. "Finish job" again bills 60.00. "Take back Finish job" makes the 60.00 void. The first request is sent again, from an old tab. It is told "It was taken back since with “Take back Finish job”", and the page heads it "was done before, and taken back since". The invoice of 250.00 stands.
- Cure: count the undo only where no other successful press of the same action on that record lies between the two (`stored_order`). Test with the figures above, and once for the second request, which was taken back.

## Checked and right
- **Locks.** Draft before rows, and coverage before the diaries of linked bookings, hold on both ways in. The undo's units, invoices, slips and added lines are in the list's one row lock; `takeBackPlan` then waits for nothing. Generate takes no advisory key while it holds coverage. I found no wait that is new with this piece and can circle.
- **The second try of a review.** Each try is a rehearsal under a request of its own and is rolled back whole. What was drawn is cleared first. A serialisation failure, a moved release or a stale revision is not tried again. The second try compares every reviewed revision again, so a change by somebody else is refused.
- **The repeated press** returns before any step runs. A list never runs under a savepoint, so a first press is not taken for a repeated one. The notes are filtered by the reader's rights of today.
- **Who comes second.** The record, the person's name and each moved record are read under the reader's own right; without it the name is left out.
- **The draft invoice.** "Not issued by this action" is what the list then does. Where lines join a draft, the total is that of the whole draft, and it is what gets issued.
- **Tax codes** fill only an empty cell. A withheld one has its own words and stays.
- **0348.** Execute only for `north_star_module_runtime`, tenant and environment from the trusted context, search_path fixed. It is asked only after `unit_place_rests` has refused.

## Filed (no round by itself; 1 to 3 are best done with the two above)
1. **The table is not what the code does in rows 6 and 7.** A list WITHOUT followers takes the company's row and the number series (`lockStepKeys`, `creates`) and only then the diaries of the booked units (`#lockStepList`). A list WITH followers takes those diaries first and then the company (`lockFollows`: `lockFirst`, then `lockCompany`). The record says the reverse. The company's row is taken FOR NO KEY UPDATE, so it can circle: a report that opens a job holds the company and wants the loader's diary; a change of dates on another type of booking for the same loader, one that has followers, holds the diary and wants the company. The two share no stock key. PostgreSQL ends one, and that person reads "try again"; nothing wrong is written. It is older than this piece. Cure: take the booked units' diaries inside `lockStepKeys`, after the charges and before the company. The followers test cannot show it, because it passes an empty function for the company.
2. **A company whose day begins at 04:00, on the day the clock goes back:** `closedThroughWords` says "1 November 2026" for stock closed through 31 October (Toronto, 2026-11-01T08:59:59.999Z; I computed it). Four hours are taken off as elapsed time, and that night has one more. Cure: take off twelve hours more, as the comment there intends.
3. **The day of a loss** in 0348 is read in the company's zone of today, but the loss was dated in the booking's own calendar (`f.calendar->>'zone'`). A tenant calendar in Vancouver with a company in Toronto: lost on 3 December is told as 4 December. Cure: use the booking's zone, as `booking_loss_facts` does.
4. The record says that the page never repeats a yes. It does so once, with the same request key (`surface-runtime.ts`, `invokeReviewed`, from LOST-UNIT-2). That is safe; the sentence is not right.

## Tests owed
- B1 and B2, as above.
- A plain list that opens a record beside a press with followers, on one unit, with the real company lock (Filed 1). It is a booking lock, so with a control.
- `closedThroughWords` with 04:00 on both days of the clock change; 0348 with two zones.
- A repeated press on PostgreSQL by a person who has lost the right to read the invoices since. Today only the pure function is tested, not that the gateway asks for the right.

## At the join
- 0348 is taken on packet/BATCH-277 (0348_bill_price, 0349_paper_names), and LINK-SET-LATER-S3 has a 0348 too. Give this one the next free number and make the schema snapshot again.
- `git merge-tree` against BATCH-277 conflicts only in lists and evidence: ci.yml, package.json, run-matrix.sh, LOST-UNIT-1B.expected-red.json, reachability-producers.ts. Keep both sides.
- Run: lost-says, lost-says-locks, lost-says-pairs, lost-of-several, lost-of-several-locks, lost-unit, lost-unit-taxed, bill-taken, the followers and exchange files, company-time, passing-cause.
