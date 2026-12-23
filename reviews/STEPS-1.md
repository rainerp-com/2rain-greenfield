Verdict: ACCEPT
86de5b79c18b63099b979d2eaa0020ce82c6854c

STEPS-1, second independent review: its own commits since 23efda936 (against its merge of BATCH-259, 7bd3f9831). Round 1 stands in reviews/STEPS-1.r1.md.
By reading, except where "run" is written. No database was used. The lane still runs its last gates.

## The six defects of round 1: all cured at the cause
1. **Savepoint.** Released after success and after the rollback (`linked-step-runner.ts`, `runLinkedMove`). A step refused half-way also gets the press's request number back, because the setting goes back with the savepoint. E1 and E2, one control for each way out.
2. **Return, close, clock out.** The rehearsal now runs the booking steps. Migration 0260 lets `platform.booking_apply` write the approval row itself, but only for a person on the page and only in a transaction marked as a rehearsal, which the fence of 0105 can never let commit. No grant, hold or receipt stays. E3 and E4, with controls.
3. **Dead ends.** One rule, `stepListProblem`, for compiler, form and assistant. I ran a model of my own against it: 19,446 lists of one to three steps over two linked records and the record itself. The only dead lists it accepts take a unit back and then hand it over again on the same booking, which nobody will build.
4. **One operation twice.** Each step writes under a request made from the press and the step, without a savepoint. The same press gives the same request. E5; E8 with a real automation.
5. **Lock order.** The engines' keys sorted, then the units' diaries, then the company, then the number sequences, then the rows. The key texts are the same as in `docgen-bill.ts`, `docgen-capability-executor.ts` and `assignDocumentNumbers`. K1 to K5.
6. **The words.** One function, `listWholeness`, for the person, the approver, the owner and the form; the assistant's guide says the same in its own words.

## Your other questions
- **All or nothing:** a step that fails ends the whole transaction. A repeated press replays every receipt. Two at once: the second waits, then replays.
- **Rights:** each step asks its own right under the locked policy. An approval binds the whole list, and comes back when anything refuses. The rehearsal uses none up.
- **A step after another:** engine actions run on the new state, in the review and at the press by the same code. One gap: small point 1.
- **GENERAL RULE: kept.** What could be live before is one step per action, a move or a booking. No rule of `stepListProblem` can refuse a single such step, and the base refused a second one, so no recorded lineage holds a list. Compiled bytes of three one-step designs are the same as on the base (run). The new refusals concern lists only: two clock-ins or a clock-out after a clock-in; a button outside the stage the list moves to; two buttons that never share a stage. **They judge recorded changes too, at every compile. From the day this is live they may only be loosened.**
- **Controls:** 24, all genuine by reading, each original exactly once. The same holds for all 388 controls of the repository on the source files this round touched (run).

## Small, not blocking
1. **A yes that can never be carried out, in one rare design.** The list moves an order line, and the order keeps a stored total that counts lines by stage. The total raises the order's revision, and a later step on that order still expects the reviewed one. Two moves: the review offers the yes, and every confirmation says "changed; check and confirm again". With a bill step the review itself refuses, in the wrong words. Nothing wrong is written.
   Fix: all rows are locked before the first write, so compare every step's reviewed revision there, once, and let the steps write on the revision of that moment. `checkActionStep` already does the first half.
2. The same fix lifts a refusal that ordinary owners will meet: "Finish the visit: finish the job, bill the job's lines" can finish, but is refused ("cannot move a linked record and also make a draft from it"). It is listed as a decision. Until then the sentence should name the way out: put both on the job's own action.
3. Two more sentences name no way out: "Two steps of this list never work in the same stage of the linked record" and "... in the stage this list moves the linked record to". Name the stages, or say which step to take off.
4. `step-draft.ts`: "this press was done before" looks for any receipt with that key, also of another action or person. Then the draft is not compared with what was shown. Add the action and the person to the question.
5. A list of moves and hand-overs only is not rehearsed: a check on the linked record is met at the confirmation. Claim 5 says "the review runs the whole list": say "a list with a draft or the clock".
6. Two companies, and a record whose header and lines are both numbered: the button takes header, then line; the list takes them sorted. A deadlock is possible there, and safe.

## Join notes for BATCH-262
**Silent, git shows nothing:**
- **`doneByOwnStep`** in `move-condition.ts` (BOOKING-EDGES-1, GREEN-TAG-1, FACTS-1; FACTS-1 also uses it in `projections.ts`): it drops the condition "the job must be Started" when a step starts the job. With `whenRefused: 'goOn'` that step may stay undone, and the visit then completes with a job that never started. Count only steps without `goOn`. This is the one that does harm.
- **BOOKING-EDGES-1 `record-holds.ts`**: `stepOf` finds `keeps` by the link alone. With "hand over" and "move" on one link it reads the hand-over: `keeps` is lost and the unit is let go. Find it by step ID. `stagePutBy` asks for a move on that link and is right.
- **`record-hold.ts`** of BOOKING-EDGES-1 (`find`, first move only): take FACTS-1's version, which reads all moves and knows `goesOn`, and carry `keeps` over.
- **`stepListProblem` and BOOKING-EDGES-1**: a step that keeps, frees or finds the unit elsewhere may leave it in another stage than its move says. Give no `leadsTo` for such a step, or an ordinary list is refused. The review's `sameRecord` has the same question.
- **BILL-LINES-STAGE-1 is in 261:** a button without chosen stages does not bill a cancelled record, and `linkableAction` does not know it. "Cancel, then bill lines" is accepted and never works. It must go in with 262: later it would be a stricter check on recorded changes.
- **Migration numbers:** 261 already has 0260 and 0261; this packet has 0260, BOOKING-EDGES-1 has 0260 and 0261. Different names, so no conflict. This one restates `platform.booking_apply`; none of the three siblings does.
- **Readers:** 261's highest is 180. BOOKING-EDGES-1 brings 176 to 178, FACTS-1 183 to 185. This one is joined last and stands above all, in every family.
**By hand:**
- **SERVICE-DUE-1:** keep its wait inside `serialize` of `docgen-capability-executor.ts`, after the grants. The list takes the same key earlier, so the wait sees what the list has already done. Test: a list that makes the next service while the last is open says so in the review.
- **GREEN-TAG-1 and FACTS-1:** a list and an opened record on one action open two host transactions and fail. Decide: one host, or refused in the design. Their `attempt` is optional, but `withConfirmedStepRequest` needs `attempt.whole`. The first move of an opened record runs under a savepoint, so a bill or a counted move there meets round 1's defect 1.
- **READ-RIGHT-1:** `approval-linked-step.ts`: keep `undeclared` with `whenRefused`, `acts`, `own` and `listed`.
- **ONE-DOOR-1:** what runs after the receipt (`after.counting`) must stay before the first engine step, and `linkedRequests` must go beside `linkedCommands` in the merged writer. Without it E5 fails.
- **`runLinkedMove`:** the target may be the unit after an exchange (`moveTargetNow`). The locks take `reviewed.targetRecordId`, so the review must store that unit.

## STEPS-2
The stored format carries it: optional members, a new kind in the catalogue, one more reader. One wall in the runner: "set a field on the job, then move the job" meets the revision check of small point 1. Do that fix first. For several records in one step, the request identity must also name the record, or defect 4 returns.

## What the record must say
The gates and controls of round 1: today it lists only the nine older controls and not the `step-edges` runs. Claim 5 as in small point 5. The rare case of small point 1 belongs under "Dead ends that stay possible". The record has 87 lines; the limit is 80.

## Not verified
No PostgreSQL, browser, control or full suite was run. Small points 1 and 6 are not run. Trial merges were made one sibling at a time; the merged code was not built or tested. The packet's three older pure test files (16 tests) and `step-edges` (8) pass (run). One test of `linked-step.test.ts` cannot run in my copy, because its sandbox may not read linked modules; round 1's copy fails the same way.
