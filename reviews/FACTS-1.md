Verdict: REVISE
dcb627bab8b1ca8256a6d10cfa8488c8dc532f5c

Round 3. Range: own commits since eada74ff5 (d675f60c7, fbe387a36, dcb627bab). Round 2 is kept as FACTS-1.r2.md.
One blocking defect, one test that is red here, small points. Everything else asked for in round 2 is done at the cause.

## Blocking
**B1 is open again for one ordinary rule more; round 2's code refused it.**
Example, sent through the real Customize (`applyCustomizationPatches`), Jobs (Open, Closed) and Visits (Planned, Started, Finished):
1. "Finish" on Visits also does "Close" on the Job.
2. "Close" on Jobs waits until every Visit is Finished.
3. "Finish" on Visits only while the Job is Open.
1 and 2 alone are refused, rightly. With 3 the set is APPLIED, in all three orders tried, and also when 3 is the older guard (empty link refused). At eada74ff5 all of them were refused.
With two visits nobody can ever finish one: Finish asks Close, Close asks for the other visit. With one visit it works, so a trial with one visit shows nothing. Leaving the rule on Close off, one of the two could finish.
The approver reads the three rules and no warning, although 2 was refused a minute before without 3.
The same, accepted now and refused in round 2 (ord3.mts): bill "Pay" closes the order and is allowed only while the order is Open; delivery "Deliver" only while the order is Packed; repair "Finish" only while the unit is In shop and also gives it back; a part that may finish only while the whole is Running and also finishes the whole.
Size: 144 of 864 designs of a job and its visits (worse.mts); all 144 were refused at eada74ff5.
Cause: `ThreeRecords.#stuck` (record-wait-states.ts) refuses only when BOTH could make the move without the rule. Here only one could (it closes the job, the other then stands before a closed one), so the walk calls it the owner's own dead end. But with the rule NOBODY can. The question is: do fewer of the two get there with the rule than without it?
Fix that I tried in my own folder: run the walk without the rule too, note there whether one of them gets there, and refuse also when one can without the rule and none can with it. All 144 and all five examples are refused again; every ordinary design by hand stays accepted, also "accept one quote, reject the others", with and without "only while New". 17,500 random designs: dead ones accepted 21 of 3,683.
**The truth test hides it:** `record-wait-truth.test.ts`, `dead()`, uses the same sentence ("not both with the rule, but both without"). `waits: ['Draft','Open']` with `Finish` + `Close` is in its own family and is counted as agreement. So "none that two can never both finish was accepted" in the record is not true. The truth must count how many of two get there with the rule and without it. One test through Customize (the three rules above) and one control.
Do it before this goes live: by the GENERAL RULE the compiler cannot become stricter later about a design that is live by then.

## Must be put right with it (not a defect of the product)
**N1. A clock in a unit test.** `record-wait-ring.test.ts`, "a design with too many rules ... is answered within a second", asserts `ms < 1000`. Here it is red in 5 of 7 runs alone, at load 2 (1,047 to 1,555 ms), and in both runs with its neighbours. It will turn full runs red at random. The packet counts work, not time: assert the counted work, or a bound far away (10 s).

## Answers
**1. The walk.** My round-2 examples (a) "Plan again" and (b) the machine that goes round are refused, (b) through the real Customize in both orders, also with "Planned" ticked. My family of 5,632 designs of a job and its visits: all 4,224 that can end are accepted; of 1,408 dead ones 1,056 are refused; the 352 others are those of B1 above ("dead without the rule too", in the packet's sense). Random plausible designs of two and three types (about 29,000 in two forms): dead ones accepted went from 6 in 100 to under 1 in 100, all seen are of the listed kinds (order of work over three types; a whole and its parts with a third type). No ordinary design by hand is refused: job and visits, rental with several units, purchase with receipts and bills, repair with a check, whole and parts, quotes.
- *"Refused although another action ends in the same stage":* acceptable. An action that waits for the job to be closed while the job waits for every visit is a dead button for every visit that is there before. But the record's reason is not quite true: a record made AFTER the closing can use it. Example: "Receive on Return only when the order is Closed" and "Close waits until every return is received": refused with "Neither could ever be done", though a return made after closing works. After a reopening it is a real ring, so refusing is defensible; "let the rule only warn" is the way on. Say it so in the record.
- *"Accepted although dead":* a rule for stages nothing leads to: no normal business. The order of work over three types: rare; I found it only in designs that nobody would write.
- Not listed, by the ruling: where "Reject" on a quote is marked as cancelling, "Accept also confirms the order" with "Confirm waits until every quote is Accepted or Rejected" is refused although it works; with an ordinary Reject it is accepted. List it.

**2. The bound.** A company of 60 record types in three businesses, 93 links, up to 40 of them with a rule from both sides, is checked whole (0.2 to 0.3 s here). "Not checked" comes when, besides, three pairs of types are joined by TWO links that both carry a rule for many: possible, not ordinary. Even then the plain cases (a visit that closes its job; the visit that waits for the closed job) were still refused. The words are plain; they name no type, which is fair. The line comes only when a rule or a linked step changed. At the bound one answer takes 0.5 to 1.5 s here, and one save asks more than once.

**3. What is held.** Live ones and archived ones that are not over; if both are more than 500 together, the live ones only (listed). An archived one that is over is not held and need not be: brought back it still meets the rule; brought back AND reopened needs two commits, which is the same as "reopened afterwards". One that is brought back between look and lock is either held or the count differs and the answer is "Try again". 500 live: goes; 501: refused in words that name only a way out that exists. Both locks are NOWAIT and nothing is held at a refusal by the first look. Right, by reading.

**4. An answer as a value.** Only `unmetConditions` calls `unmetFacts`, and it takes the sentence alone; no log, error body, page or assistant gets the value today. Every `value` is given under the same condition as the names in the sentence; `null` without the read. A booking that may not be named takes type and number away for all. Two words of the comment are not exact: bookings are not capped at three; "in" a clock fact `entityId` is the record's own type.
General enough: HAS-NOW-1 can read who and which stage from it; nothing to rebuild.

**5. GENERAL RULE.** 68,900 random designs with only the older rules and linked steps: word for word the same answer as GREEN-TAG-1 (88d578bd1). `manyWaitProblem` answers null when no refusing `linkedHereIn` exists. So nothing that could be live before this packet is judged more strictly. When a rule of this packet is live and a later change makes the ring, that change alone is refused, with its own place in the list. A small wrong word: "Let the rule you add now only warn" is also said when the last change is a step or an action.

**6. Controls.** All originals in all files of `test/evidence` (5,647) occur exactly once. Of the new pure ones I ran `facts-ring-of-three`, `facts-second-step-unread`, `facts-value-for-a-stranger`: red for the declared reason. The others need a composed company or PostgreSQL: read, they name the right lines.

## Join notes for 261 that the record lacks
1. **The hold files of BOOKING-EDGES-1 round 8 (bdb979111).** `holdSteps`, `holdStates` and `mutualWaitProblem` are gone there (`stepDoes`, `stepOutcome`, `takesAnew`, `mutualWaits`). The last argument of `manyWaitProblem` (gives, holding, blocked) must be written anew from them, WITH `keeps`: a step that keeps the unit gives nothing back. A stand-in `{empty sets}` compiles and accepts dead designs.
2. **`retired` moves.** There an action whose operation is retired is marked `retired` and the pair walk skips it. `RingMove` has no such word: hand the new walk only moves that are not retired, or a retired "Done" makes a dead design look alive.
3. **`mutualWaits` compares by the sentence.** `manyWaitProblem` gives only the first ring, so a second one behind it is not seen as new. With `older: false` the compiler refuses anyway; keep it so. The walk is then asked in the before list, the after list, the compiler and for the approver: up to four times 1 s at the bound. Ask it once for each design.
4. **`mutualWaitUnchecked`** must stay exported and read the same walk; no conflict will show that it was forgotten.
5. **Numbers.** 174 is RETURN-CREDIT-1's `LINE_STOCK_ORDERED_ON_OPERATION_READER`, and on 260 with 175 for `SHOWN_TOTAL_SURFACE_READER`. RETURN-CREDIT-1 also has 176 to 178, the same three as BOOKING-EDGES-1. `LINKED_STEP_LIST_OPERATION_READER` of STEPS-1 is 186. This packet's must be above GREEN-TAG-1's 183 to 185 and all of the 170s, below STEPS-1's. Migrations: 0257 is taken by `merged_records` on 259; 0260 is claimed three times (`arrival_holds_rollback` on 260, BOOKING-EDGES-1, STEPS-1), 0261 twice.
6. **STEPS-1 round 1 (d86908013):** `relationId` is absent on an `action` step; `typeOf` reads only `move` steps, right as it is. `goOn` passes a refusal by the linked record's rules and a wrong stage, not a missing right: the walk agrees. Its savepoint is released; the locks of the fact inside an undone optional step end with the rollback.
7. **READ-RIGHT-1:** `linkedHereIn`'s `readQueryId` and `name()` must take the read that the type's create reads back (`pinnedRecordReadQuery`), else a role with only the bookings read sees names.
8. Text conflicts by hand with BOOKING-EDGES-1: record-hold, move-condition, move-conditions, apply, compiler, reader-rungs, link-set-dependents, booking-binding-schema and the executors; with STEPS-1, READ-RIGHT-1 and RETURN-CREDIT-1 nine to fourteen files, none of the walk's.

## Not verified
PostgreSQL tests, the 500 of 50,000 timings, the clicked pages, `test/unit/record-facts.test.ts` (too heavy here), the last gates (still running), full CI. The locks and the race are judged by reading.
