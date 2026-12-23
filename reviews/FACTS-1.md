Verdict: REVISE
eada74ff5155605c2068351a7ac1014a4104b22c

Round 2. Read: dfc4739e5, 92e4f3c3e, b95d04670, 631c92411, eada74ff5; by meaning 830dea9be and the merge e8f8ffeae. "RAN" = run by me with node in my own folder, no database. The gates that still run do not count here.
N1 (one count), rights, words and controls are right. Two things are not: B1 is closed for the examples of round 1, not at the cause; and the bound of 500 does not hold after the way out that its own sentence names.

## Blocking

### B1, still open. The last of many: two ordinary designs are accepted in which two records can never both finish
`packages/canonical-model/src/record-wait-ring.ts`, `unmet` ("The step is left out when the linked record is already there") with `#canBe`. The walk asks whether the job was EVER closed, or the visit EVER in a wanted stage. A stage a record comes out of again then counts as help for good.

**(a) Round 1's own design, plus "plan a cancelled visit again".** Visits: Planned, Started, Finished; Cancel; "Plan again" from Cancelled to Planned. "Finish on Visits also does Close on the Job". "Close waits until every visit is Finished or Cancelled".
- Visits A and B, both begun. Finish A: refused, B is open. Finish B: refused, A is open. No action of anybody changes that (RAN: the only state reachable is the one they are in). Exactly round 1's case.
- RAN through `applyCustomizationPatches` on the lane's own fixture: applied, in both orders of rule and step, also with "Start waits until the job is Draft, Open or Unit in repair". The same design without "Plan again" is refused in all four.
- Why: the walk cancels the visit, closes the job, plans the visit again, and then leaves the step out. Nobody works like that, and once two visits are begun even that detour is gone.
- The record says: "Ticking 'Cancelled' does not help". It does, as soon as there is a way back.

**(b) A linked record that goes round: free, in repair, free.** "Begin on Fixes also does Take in on the Machine" (Free to In repair). "Close on Fixes also does Give back" (In repair to Free). "Give back waits until every Fix on it is Closed": the machine is free when the last repair is done.
- One open repair works. Two begun on one machine: neither can ever be closed, by any order of any action (RAN, every state followed: the only state reachable is the one they are in).
- RAN through Customize in both orders, also with Planned ticked: applied, `mutualWaitProblem` answers null.
- Why: Free is where a machine starts, so Give back counts as "already there". Units, machines and vehicles all go round. (Where "In repair" also stops bookings, a step that gives back stays undone while another holds it, so two begun repairs do get through there (read, not run); everywhere else not.)

**How much.** My own truth, by following every state of small companies (one and two records of each type, whole and parts, chains):
- 5,632 designs of one job and its visits (cancel, plan again, reopen, a second Finish, steps, rules): 4,224 in which both can finish, all accepted; 1,408 in which they cannot: 1,024 refused, 384 accepted, every one with (a)'s way back.
- About 60,000 random designs over one to three types: some 6 of 100 dead ones are accepted. Leaving the moves marked "cancels" out of the walk finds most of these.
- **No ordinary design is refused.** By hand: job and visits, rental order with several units, purchase order with receipts and bills, repair with a check, whole and parts, first visit opens the job: all accepted. Refusals I looked at were true for the action they name.

**Fix expected, at the cause, not two more cases.** For a linked step into a move that refuses by `linkedHereIn` over the same link, follow every state of THREE records: two of the linking type, both where the action begins, and the linked one where the step begins; no cancelling moves; the machine's real present stage, never "once reached". Refuse when both cannot make it although they could without the rule. RAN as a trial of 10 lines: it finds (a) and (b) and all of the 384 but 96, which are dead by another rule without this one; still accepts all 4,224, "Done" beside "Finish last", and every ordinary design above. Leave cancelling moves out of the ring walk too: today "Finish waits until the job is Closed or Cancelled" with "Close waits until every visit is Finished" is accepted, and no such job can ever be closed.
**Tests.** (a) and (b) through Customize in both orders and one by a hand-made release; the ordinary designs stay accepted; one control that counts a stage once reached.

### B2. More than 500 records are held after all, exactly when the owner follows the sentence
`packages/postgres-provider/src/record-facts.ts`, `linkedHereFact`: `before.live + before.buried > MAX ? 'live' : 'all'`. `buried` counts only archived records that are NOT over. `'all'` locks every archived one.
- 50,000 finished visits on one record: "Archive those that are over". The owner archives 49,500. Next press: live 500, buried 0, so `'all'`: 50,000 rows are locked FOR SHARE NOWAIT. Anybody who has one old archived record in hand makes the answer "try again".
- The lane's own test does this ("500 held in 0.2 s"): it held 50,000. The claim of control `facts-many-not-held` ("One action never holds more than 500") is not true, and ruling 2 ("lock only what must be locked") is not met.
- **The other way out does not exist.** "Or have the rule only warn": a rule that is live cannot be changed to a warning (RAN: "already looks at this") and no change takes it off. So 501 visits have one way on: archiving finished work one by one.
**Fix.** Lock the live ones and the archived ones that are not over, no others. Then either let the same rule sent again as a warning replace the refusing one (small, generic, and it makes the three sentences true), or say only what exists. The ring's "take one of them off" has the same fault when the other rule is live.
**Test.** 500 live and 600 archived finished ones, one of the 600 held by another connection: the action goes through. One control.

## The questions asked
2. **The stored row: right.** Written by the pointer trigger under the pointer's row lock, once; release content never changes, so rollback and reactivation find a true row; two activations wait for each other. A release activated before 0257 keeps an empty `counted` and is read from its catalogs. `progress_record_remaining` against 0149's text, line by line: same fence, same reads, same fallback to the policy, same "not known" (a read with no permission in the older catalog too), same sums, same company; also the same as 0115's text for a release without chains. Lines of another company are missing from the answer, so "not known". Revision 0 cannot come from a page: the reader sends the stored revision. Nothing new is granted.
3. See B2. The number is told only with the read and only when all are of this company.
4. **Locks.** `linkedHereIn` gives its refusal before it holds anything. `countedInFull` still locks the lines first and then counts: the record's sentence 6 is true of the first only. No deadlock: after the record's own update everything is NOWAIT, whatever BOOKING-EDGES-1, TOTALS-KEPT-1, STEPS-1 or MERGE-RECORDS-1 hold.
5. **Rights: nothing found.** Without the read one sentence, whether something is open, nothing exists, or there are too many. A retired type gives no sentence at all.
6. **Nothing of round 1 broken.** Controls: all 22 originals, and those of GREEN-TAG-1, BOOKING-EDGES-1, CANCEL-EFFECTS-1 and UNIT-EXCHANGE-1, occur once (RAN). The three of the walk are red for the right reason (RAN). `p2p2-dispatch-decided-once` pointed at a text that 0257 replaces; 51230a821, after this SHA, puts it right, and it was the only one (RAN).

## Not blocking
- **N1.** List a third gap: designs dead only by the ORDER of work (the walk takes "once reached" as reached). Only the code's comment says it.
- **N2.** The walk tries every choice among parallel links: 10 types with two ruled links each 0.2 s, 14 types 3.5 s, doubling each time. Follow only links that lie on a ring, or bound it.
- **N3.** A type whose stages a live rule asks about can never be retired, because the rule cannot come off.
- **N4.** The record's claim block still names the head and files of round 1.

## Join notes (BATCH-261: BOOKING-EDGES-1, GREEN-TAG-1, this; trial merges in my own folder)
- **Silently wrong: `linkedIn` after an exchange.** BOOKING-EDGES-1 now asks `unitNow` in `move-conditions.ts` (the unit it has now, not the stored link). Here that code lives in `record-facts.ts`, `linkedFact`. Taking "the door only" loses it without a conflict where it matters. Carry `unitNow` over, and its import.
- `record-hold.ts`: theirs is `mutualWaits`, a list with `older`; add the ring as `older: false`. `apply.ts` compares with what waited BEFORE the last change: the ring must be in both lists.
- **STEPS-1:** the walk reads only the FIRST linked move of an action; read all of the list, or B1 hides in the second. A step with `whenRefused: 'goOn'` is no wait: counted, it refuses the very design STEPS-1 is for.
- **Reader:** 174 is below BOOKING-EDGES-1's 176 to 178 and GREEN-TAG-1's three. Give it the next number above all joined before it, below STEPS-1's.
- **Migrations:** 0255 to 0257 are taken on 260 (daily items, clock facts, merged records), 0260 and 0261 by BOOKING-EDGES-1. After renumbering, change the file names in both manifests (`FACTS-1`, `P2P-2`). No other branch touches 0149's functions.
- By hand on 260: `surface-composition.ts`, `surface-runtime.ts`, `app-server.ts`, `linked-step.ts`, `inventory-posting-service.ts`, `module-runtime-interpreter.ts`, `record-writer-transaction.ts`, `semantic-operation-gateway.ts`. `booking-task.ts` merges without a conflict and keeps `name()` with the first plain get: use `pinnedRecordReadQuery`.
- `block-pairs.ts` (on 260): the rule and link entry says "only as a count of them, by their fields and not their stage, and no form offers it": no longer true. Rule+count and stage+time too.

## General enough?
- **"The last visit closes the job": yes, without a rebuild.** The fact is asked inside the step's own move, sees the visit in its new stage, and holds the others; STEPS-1 only has to turn that refusal into "not done, and why".
- **"Who has this now": a new entry, not a rebuild, but not `linkedHereIn`.** That follows the stored link, so an exchanged or returned unit still counts. It needs its own entry over the stored holds, and the answer as a value (who, since when), where today an entry gives only a finished sentence or null.

## Not verified
No PostgreSQL, browser, typecheck or build. B2 is read from the SQL, not tried with two connections. The packet's file `record-facts.test.ts` did not end here in ten minutes; the ring's own unit file is green. Times of the lane not measured again.
