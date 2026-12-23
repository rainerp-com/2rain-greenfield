Verdict: ACCEPT
f3ceabec9d2b59f228113d244240785002c45017

STEPS-1, third and short read: 86de5b79c..f3ceabec9, against "STEPS-1 ROUND 2". By reading, except where "run" is written. Round 2 follows below, whole, with its join notes; round 1 stands in STEPS-1.r1.md.

## Round 3: can another person's change slip through? No
The press locks the pressed record, every linked record, their parents and the billed lines (`FOR UPDATE`). Only then does `checkReviewedRevisions` read each linked record and compare it. Nothing is written before that, and the locks stay to the end.
- **Changed after the review, before the lock:** the comparison is a new statement after the locks, so it sees what the other person saved while we waited: "changed". Archived meanwhile: "unavailable".
- **Changed after the comparison:** not possible, the row is locked.
- **The link itself changed:** the link is a field of the pressed record, whose own write compares its revision. Every step also reads the link again and compares the record it names.
- **The pressed record:** compared by its own write, the first one. Its later engine steps take the revision of that moment.
- **A record the list makes:** no later step can name it today.
- **The same request again:** the receipt answers before any lock or comparison. An engine step finds the revision it was sent with by the digest of its receipt; no other revision can match. A press that failed left no receipt and is compared like new.
- **A line changed without its header:** the revision does not tell it, and never did. The draft is compared with what was shown (E12), without date-times, numbers and the bill's header, as listed.
- **One linked move alone** (live before this packet) takes the same locks and comparison. `linked-changed-record` points at the new line.

## Is the press's own change ever taken for another person's? In two rare cases, both safe
1. **Hand over or return after a move of a line**, on a record whose stored total that move raises. The booking command carries the reviewed revision and the engine compares it (0062, line 375). The record lists it.
2. **Not listed:** a linked move that needs an approval of its own. An approval is bound to the record's revision. If an earlier step raises that revision, the approval no longer fits. Example: mark the line delivered, then close the order whose Close was approved. A list of moves only offers the yes, then says "needs approval". With "only when it can" the order stays open and the page says so.

## Round 3: the other points
- "Finish the job, then bill its lines" is allowed now (E11). The two sentences name a way out. "Done before" asks for action, person and key (E12). The record has 80 lines, claim 5 is right.
- Run: 24 unit tests of the four step files pass. My model of 19,446 lists gives the same picture as before, without the lifted refusal. Three one-step designs keep their bytes. All 302 controls on the six source files touched have their original exactly once. The three new controls and the three re-pointed older ones are genuine by reading.
- Not tested, only read: a change saved WHILE the press waits for the lock. E10 saves it before. One test with two connections in 262 would hold it.

## New for 262
- `checkReviewedRevisions` reads `targetRecordId`: with BOOKING-EDGES-1 the review must store the unit after an exchange there. After that join it must be the unit that is locked AND the one that is moved.
- BOOKING-EDGES-1's `runLinkedMove` still hands over the reviewed revision. Keep this packet's `b.revision`; the comparison at the start must stay the only one. Both `linked-changed-record` and `step-edges-changed-by-another` must be red after the join.
- The record says the refusals of a list judge recorded changes too. With BOOKING-EDGES-1's word "recorded" that ends: `stepListProblem` is asked in the compiler, so it needs a way past for recorded changes, else the note stays true.
- One `stepRevision` search looks 256 revisions far. If a sibling raises a record more often in one press, a repeat says "unavailable" although all was done.

## For STEPS-2, the traps first
1. **A repeat of a finished press must say "done".** `stepRevision` finds the old revision only while the input is exactly `{recordId, expectedRevision}`. Add a reviewed total to the input and it finds nothing: the page says "unavailable" about a bill that WAS issued, and the person issues again. Teach it the new shape, with a test per kind: same key twice.
2. **The stock engine commits by itself.** `inventory-posting-service.ts` takes its own connection, `BEGIN` and `COMMIT` (1917 to 1937). Called as it is, the stock is gone although the list is refused later. It has a `joined` way in (unit exchange). Red first: the last step refuses, and no movement is there.
3. **Reads on another connection.** The posting executor reads the slip through `withTrustedRequestTransaction` (260, 882, 922), which opens its own connection. In a list it sees the slip as before the list: silently wrong lines, or no slip. A second connection that asks for a row the list holds waits for its own press, and the database cannot see that as a deadlock. Every read on the held connection (`withRecordWrite`).
4. **Order of locks.** The stock identities are locked before the request key and the release pointer, at the top of the transaction. In a list the action's own write comes first, so take them in the action's `serializeBeforeRequestKey`, for all stock steps in one plan; also Issue's customer key (`northstar.openitem:counterparty`) and its number, in `lockStepKeys`.
5. **The rehearsal of Issue leaves a row.** Its approval is written through `approvalPool`, another connection, and stays when the rehearsal is undone. Bookings were solved with 0260. Do the same, or say plainly that an unusable rehearsal row stays. A new grant is not yours to give.
6. **A review now holds what others need:** stock, the customer's key, the number series, up to 15 s. Measure Issue by hand beside open reviews.
7. **`lock_timeout`:** the stock engine sets 15 s for the rest of the transaction. In a review (5 s a statement, 15 s in all) set it back after the step.
8. **What the person read is not bound yet.** The approval does not cover figures, and the draft comparison leaves out numbers, date-times and the bill's header. For Issue bind total, tax, due date, accounts and period; for stock each line's part, place, quantity and number. Say what changed.
9. **"Bill, then issue it" names a record the list makes.** It has no link, no reviewed revision and another ID in the rehearsal than at the press. Hand it over by step, inside the list, never through the token; its figures must equal what was shown.
10. **Set a field, then something else.** Moves and drafts take the live revision. Hand over and Return do not, and an approval of the linked record breaks (the two cases above). Refuse those orders in words or cure them; the field write goes before drafts. Its value ("today") is fixed at the review and shown.
11. **No savepoint around a step.** Many checks of the books compare transaction numbers, so a posting step may never be "only when it can".
12. **Issue with money applied at once** (a deposit, a credit) refuses inside a list today (`leg && attempt`). Keep that, with a sentence at the design and in the review.
13. **Nothing outside before the commit:** mail, files and events go only through the outbox rows of the same transaction.
14. **Requests:** each posting step runs under its own request (`withStepRequest`), or two postings of one action share one event. The unit exchange already found this for stock (0070).

## Not verified in round 3
No PostgreSQL, browser or control was run; E9 to E12 were read. The two rare cases above are by reading. Nothing merged or built with the siblings.

---
# Round 2 (86de5b79c, ACCEPT), whole. Its small points 1 to 5 are done in f3ceabec9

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
