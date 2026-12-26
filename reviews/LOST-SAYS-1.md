Verdict: REVISE
5ab1c7c555c00393be3b1e5dd55a4a7aa095a97f
Fourth read of LOST-SAYS-1: only the difference since dda891fb9. By reading (git show, diff, grep); no test was run. The earlier reads stand below.

## In short
P1 and P2 are each cured, each with a sound test and control. One small point is left, where the two meet: P1's new refusal also stops a loss, which the ruling P2 says is never stopped for a linked record. Part of it is mine: the cure I wrote for P1 in the third read did not except lists that end a booking.

## What is right
1. **P1, a step gone since the press.** `refuseOtherSteps` (press-steps.ts:1611) now also reads the press's own change document. Moves and hand-overs count, also one that found nothing to do. A step a rule did not ask for does not. Actions ("started") are judged by their receipt, as before. Read by company and environment; no migration.
2. **P2, a loss with a linked record.** `whatStays` (press-steps.ts:1066) goes on where the list ends a booking. The note stands in the review and is bound to the yes by the digest. The record is named only to who may read it. For all other lists the refusal stays.
3. **Tests and controls.** Both cases check what stands afterwards: booking, stock, 11,300.00 void and the visit as it was; or 250.00 open and the job still billed. `ls1-a-step-gone-since-counts` and `ls1-a-loss-can-always-be-taken-back` each remove exactly what their test needs. The new text of `lu1b-changed-steps-unseen` still removes its protection.
4. **The sentences** are true for the list as it stands today, and the refusal now says how the record itself goes back.

## Blocks

**B1. A loss is refused again when its linked step was taken off the list since (press-steps.ts:1343, 1650-1660).**
- *Scenario.* "Lost with its visit" ends the booking, issues 11,300.00 and calls off the visit. A week later the owner takes "Call off" off the list and publishes. The unit turns up. "It turned up" is refused: "The steps of that action were changed in Customize since it was pressed ... Undo each part by hand."
- *What is wrong.* By hand is not possible: a loss goes back only by the action (`booking.lossNeedsAction`). The booking stays lost and the unit out of stock. Whoever follows the sentence makes the 11,300.00 void and is left with a loss nobody is billed for. At dda891fb9 this undo went through, though without a word about the visit. The packet's record says "a loss is never refused for a linked record"; here it is.
- *How bad.* Nothing wrong is written, and there is a way out that no sentence tells: put the same step back in Customize (it gets its old number again when that number is free), publish, then undo.
- *Cure.* Where today's list ends a booking, a gone step that is an ordinary move does not refuse. If it moved a record, it joins `stays` with the same sentence; if it moved none, nothing is said. Take the action from `pressed_steps` and the record from the stored entry, not from today's list by step number: a number that became free may belong to another action now. Where the action itself is gone from the app, say it without its name. Gone hand-overs and gone steps with a receipt keep refusing, as accepted in LOST-UNIT-1B.
- *Owed.* The loss case once more with "Call off" gone since the press: the note names the visit before the yes, the booking stands as agreed, stock is back, 11,300.00 is void, the visit is unchanged. One control (bookings) that puts the refusal back.

## Filed (words only, no round)
- The refusal names only the first linked step. Where two moved a record, the second is not in the instructions.
- "Was done with it for another record" is also said of a step that found nothing to do or that a rule did not ask for.
- A gone move that moved nothing refuses a list that ends no booking. Safe, only stricter than needed.
- For a loss, a linked step that only let go of a record is not told.
- "If it has to go back, press ... on it" supposes that the record still stands where the press left it.

## At the join
The notes of the second and third reads stay valid (277: diaries inside `lockUnits`, each kind's row in one statement, `lock-order.test.ts` follows; S3: links changed later; a new number and snapshot for 0348). New: the reader test of g16 holds the exact text of the query in `storedSteps`; a lane that changes that query changes the test with it.

After the cure only that difference needs a read.

# Third read, at dda891fb9

Verdict: REVISE
dda891fb9c91481cffcab74ee3b3d194dd2a8a61
Third read of LOST-SAYS-1: only the lane's own difference since 526b0d449 (dda891fb9; the merge of batch 276 left out). By reading (git show, diff, grep); no test was run. The earlier reads stand below.

## In short
The refusal is right for the list as it is designed today. Two holes are left, both in press-steps.ts and both small. B2 comes from my own advice, which said to refuse every list with an ordinary move step; for a list that reports a loss that was too much.

## The five questions
1. **Every case, every door: yes, but for B1.** Two links with one action, another machine picked, J1 and J2 on one truck: all refused, because the design decides and nothing is searched. `takeBackPlan` runs in the review and again at the yes, in the one gateway that the page, the assistant and every other door use, before anything is written.
2. **Too much:** "Report lost" and its undo go through, also for one of several: its steps are on the booked one (`acts` moveBooked), not ordinary moves. Lists that only post go through. Too much is B2.
3. **The way out by hand:** for a job, each step named is possible and in the right order (void first, then put back). For a loss it is not possible: B2.
4. **No guess is left in the undo.** `movedBy` is gone. `movedWith` (press-told.ts) still goes by `xmin`, for one sentence only, under the reader's right and only while the stage stands; filed by the lane, right so.
5. **The wiring is held:** `lock-order.test.ts` turns red when `#lockStepList` takes a diary outside `lockStepKeys`, or the company before the diaries. It catches trap 1 of the join with 277.

## Blocks
**B1. A step taken off the list since the press brings the first fault back.** press-steps.ts `refuseOtherSteps` (1576-1625) and `refuseWhatStays` (1061).
- *Scenario.* Monday "Finish job": "Back in service" makes Truck 7 "Available", the invoice of 250.00 is issued. Tuesday the owner takes the step "Back in service" off "Finish job" and publishes. Then "Take back the job".
- *Result.* `refuseWhatStays` reads the steps of today: no move there. `refuseOtherSteps` does see the missing step, but asks whether it left a receipt, and an ordinary move never leaves one (postgres-trust-service.ts writes one receipt, for the action itself; a linked move gets only its change document). So the undo goes through: 250.00 void, parts back, the job "Unit in repair", and Truck 7 "Available" and free to hire, without a word.
- *Cure.* In `refuseOtherSteps` a step that is gone also counts as done where the press's own change document has an entry for it under `auditFieldId(stepId)` (moves, hand-overs and actions all write one), except one a rule did not ask for. No migration.
- *Test.* The case above, as the old one in lost-unit-cases.ts does it for a receipt; one control (bookings).

**B2. A loss whose list also moves a linked record can no longer be taken back at all, and the way out it names leads into a dead end.** press-steps.ts `refuseWhatStays` 1073-1106: the refusal comes before the line that lets lists with `endLost` go on.
- *Scenario.* "Report lost" has one more step, "Cancel" on the linked delivery visit; the compiler allows it. The loader turns up again and somebody presses "Undo report lost".
- *Result.* At bc0f5b7e2 the booking, the unit, stock and invoice came back and only the visit stayed cancelled. Now it is refused: "Do it by hand: press ... on that record, then make the invoice void, then put back what was taken out of stock." Nothing says the loss itself stays, and it cannot be undone by hand: the platform says so (refusal-sentences.ts `booking.lossNeedsAction`: "only by the action on the record that does it with its steps"; `booking.lossFirst` stops every correction). Whoever follows the sentence has 11,300.00 void and the loader in the books again, while its booking stays lost.
- *Cure.* Where the list ends a booking (`endLost`), let the undo go on as before and say before the yes what stays: "“Cancel” moved another record with it; that one stays as it is. Press “...” on it if it has to go back." It belongs in what the yes is bound to. The refusal stays for all other lists.
- *Test.* "Report lost" with one ordinary move: the undo gives back booking, unit, stock and invoice, the note is read before the yes, the linked record stays. One control (bookings).

## Filed, no round
1. The sentence says "moved another record" also where the step moved nothing: J1 and J2 on one truck (it stayed for J2), a machine that was there already, a step that was allowed to stay undone. "Press “Send to repair”" is then not possible, and does no harm. The entry of B1 (`outcome`) tells the two apart.
2. The sentence does not say how the job itself goes back: "Take back the job" stays refused. Where the design has another action ("Reopen") that one does it; add "then move this record back by another action, if it has one".

## The join
As in the second read below. Trap 1 now has a red test. For trap 2 (the rows of all things of a list in one statement, for the kinds of 277) `lock-order.test.ts` names the present call and has to follow the new one. Trap 4 falls away for lists without a loss; for a loss the linked record is only named, never moved.

---
# Second read, at 526b0d449

Verdict: REVISE
526b0d44925a8d16561faeef99bcf091c31e79b5
Reread of LOST-SAYS-1, only the difference since bc0f5b7e2. By reading (git show, diff, grep, merge-tree); no test was run. The first read stands below.

## In short
B1, B2 and the five extras of the note are cured, and the new order of locks is right in every list. What blocks is new in this difference: an undo of a list that ends no booking works for the first time, and its way back for an ordinary step ("Back in service") finds its record by a guess although the press stored the answer. Money and stock of that undo are right by reading.

## What was asked
- **B1 cured** (press-told.ts `changedSince`): a later move of the record is told in place of the press; an undo names both people; a stage is told only while the reader's own read has it.
- **B2 cured** (press-steps.ts `carriedOut`): 250.00 / Reopen / 60.00 / undo: the first request still stands, the second says it was taken back. The test proves both.
- **Extra 1, order of locks, right:** both kinds of list take stock, own key, fence, turns, coverage, diaries, company and series, drafts, rows, numbers. `lockStepKeys` has one caller, `#lockStepList`; `lockFollows` had this order. No new circle found; ADR-0094 point 9 (line row, company, header, new lines) holds.
- **Extra 2, right:** both clock-change nights with 04:00, and midnight.
- **Extra 3, right:** 0348 takes the zone of the very booking `booking_unit_lost` looks at; owner, search_path, tenant and environment, grants unchanged; snapshot has it.
- **Extra 4, right. Extra 5, right:** on PostgreSQL, with a control at the door that decides.

## Blocks
**B1. The undo leaves machines in service, or takes the wrong one, and says nothing.** packages/postgres-provider/src/press-steps.ts `movedBy` (1062-1097), used at 1248 and 1463.
- *Scenario.* A job has two links to machines, "Machine" and "Trailer". "Finish job" does "Back in service" on each, takes parts and issues 250.00. The compiler allows it: the same action over another link (linked-step.ts, `act` contains the link). For each of the two steps `others` holds the action of the other one, which is the same action, so `!others.has(operationId)` takes the step's own action out of the search. Nothing is found for either.
- *Result.* "Take back the job": 250.00 is void, the parts are back, the job is "Unit in repair", and both machines stay "Available" and can be hired out. No word of it: undefined is read as "it moved none", and `refuseWhatStays` leaves moves out. Their diaries and rows are not locked either.
- *The same guess can also name a wrong record.* (a) A step that stayed undone ("go on") beside a step that went another way (`elsewhere`) finds the other step's record, so one machine stands twice in the plan. (b) A follower of the same type, moved in the same transaction, is taken for the step's record. (c) `xmin` is no lasting mark: after a restore from a dump all rows of a load share one, and "own action first, oldest first, within 500 documents" then gives a machine of another job.
- *Cure.* The press stored it exactly. Its own change document has per step, under `auditFieldId(step.stepId)`, `targetRecordId`, `outcome` and `bChangeDocumentId` (`withLinkedMoveChanges`). Read that entry of `press.document` (as `undoneStepNotes` does); only `outcome` "moved" counts; take record and action from the document `bChangeDocumentId`. No entry, or no such document: refuse by the step's name, never pass over it.
- *Tests.* Two links with one action: both back "In repair", 250.00 void. One step left undone beside one that moved: only the moved one goes back. One control (bookings).

**B2. After the undo the job no longer has its machine, so another job can free it.** press-steps.ts 1461-1500, runtime `#takeBack` (loop over `plan.moves`).
- *Scenario.* Jobs J1 and J2 both took Truck 7 in; that is allowed, and both have it (`record_holds`). J1 "Finish job": the truck stays "In repair" for J2 and J1 lets go of it (`stillHeld`, then `hold('letGo')`, linked-step-runner.ts). "Take back the job" on J1: J1 is "Unit in repair" again, and nothing gives it the truck back. J2 "Finish job": nobody else has it, so Truck 7 becomes "Available" and can be hired out while J1 stands open on it. With one job the same: undone, it does not keep the truck from being freed.
- *Cure.* The undo gives back what the press let go: for each move step whose press let go of the record, the job has it again (`record_hold_write`, in the same transaction, under the held record's lock). It must be the record of the stored entry, not the one the link names today. If that cannot be done simply: refuse such an undo in words, before anything is written.
- *Tests.* The scenario above: after J2 the truck is still "In repair", J1's own "Finish job" frees it. One control (bookings).

If the lane would rather not build this now: refuse, by name, the undo of a list with an ordinary move step. That is what bc0f5b7e2 did, only with poor words, and it closes B1 and B2.

## Filed, no round
1. The two-session test of extra 1 calls `lockStepKeys` itself with a diary of its own. That `#lockStepList` passes its diaries there is held by no test. One press of a real list beside a followed one, or one architecture line; needed at the join, see trap 1.
2. `refuseWhatStays` skips "Generate charges" (`acts` billTime): a list without a loss that drafts charges and does not issue them leaves the draft after the undo without a word. No double billing: the draft covers the time.
3. `movedWith` (press-told.ts) finds what a press moved by `xmin` too. It only makes a sentence, but after a restore it can name a machine of another press. Same cure as B1.

## The join into 278, on top of 277
Conflicts that show themselves: press-steps.ts and module-runtime-interpreter.ts (277), surface-runtime.ts (imports), record-changes-read.ts (S3), snapshot, package.json, matrix, shards, expected-red files. 0348 is taken twice (277 has 0348 to 0352, S3 its own 0347 and 0348): this piece gets the next free number and a new snapshot.

**Wrong without a red test:**
1. *Diary and company.* 277 has its own `undone.units` and takes the diaries AFTER `lockStepKeys`, so after the company. If its block wins the conflict, the old reversed order is back, and the test and control `ls1-the-unit-before-the-company` stay green (filed 1). Keep this side: diaries inside `lockUnits`, 277's loop gone. Of `keysOfTakeBack` keep this side whole; it holds the lost one too.
2. *Kinds.* In 277 (0352) `lock_record_allocations(type, id)` also takes the row of each kind of the thing. Called once per thing, two things of one kind go A, kind, B, while a hand-over of B takes its rows by key, perhaps B, then kind: PostgreSQL ends one of them. An undo that moves two machines (B1) makes this ordinary. Take the rows of all things of a list in one statement, ordered by key, in both kinds of list. Run it with two machines of one kind beside a hand-over by kind.
3. *Lost ones of a kind* (cb91b75d1): `booking_unit_lost` decides in 0352 at two places and in `unit_lost_on`. It is one function of 0347: nothing may restate it. After an undo of a loss the machine must be offered and given by kind again: batch-277-kind-lost holds this side if it asks after the undo; look, and add that line if not.
4. *A link that changes later (S3).* Once "Machine" of a job may be changed after "Finish job", the undo must move the record that was moved then, never the one the link names now. The cure of B1 does that; B2 must not read the link. Where the two differ, refuse. One test: finish with Truck 7, change the link to Truck 8, undo.
5. *S3 and the source row.* A button that makes a record now holds its source row FOR SHARE (docgen-capability-executor.ts `serialize`) before its create asks for the company; a list has the company first and the row after. Same source and same button key: they queue. A list without that key on that record can cross: one is ended with "try again", no wrong data. Put the three orders side by side (S3's record asks for it) and run "Report lost" beside a make button on the same order.
6. *S3's second save in one commit* (`pressWithFollowers`, `whole` inside) runs `lockFollows` while the first save already holds rows. Right as long as a link change has no steps and no booked things; do not route a list through it.
7. *S3's functions* `contact_version_allowed` and `staff_member_closed_part`: from the texts of 0349 and 0352, not from S3's own base. This piece restates neither.

**Run and keep at the join:** lost-says, lost-says-locks (all pairs), lost-unit-bare, lost-unit-pages, lost-of-several, batch-277-kind-bare, -places, -lost, -races and batch-277-lost-list, link-later-stands and -chain, company-time; all controls `ls1-`, `lu1b-`, `lu2-`, and those of KIND-COUNT-1 and LINK-SET-LATER-S3 whose text moved.

---
# First read, at bc0f5b7e2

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
