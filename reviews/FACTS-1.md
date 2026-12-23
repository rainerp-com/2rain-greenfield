Verdict: ACCEPT
1e5429a17b52540053ad61d1bbd875448fa2186f

Round 4, a short read of what changed since dcb627bab. The code is that of 1d3241bca; the later commits are records, and two comments in record-facts.ts. Round 3 is kept as FACTS-1.r3.md. No blocking defect.

## 1. The dead end is closed at the cause
`#stuck` now counts how many of two records get through an action with the rule over many and without it, and refuses when fewer do with it. That is the ruling.
- Sent through the real Customize by my own script: "Finish also closes the job", "Close waits for every visit", "Finish only while the job is open": refused in the three orders I tried, also with the older guard. At dcb627bab all were applied.
- The packet's Customize test passes here: bills and orders, deliveries, repairs, a job and its visits, a whole and its parts, every one of the six orders; the first three with both forms of the guard. By my own designs, pure: the same, refused.
- The family of round 3: all 144 designs refused again. The family of 5,632: all 1,408 dead ones refused, all 4,224 good ones accepted.
- New truth, written apart (own search over states; dead = fewer records come to rest in a good end, or a stage is lost to everybody), two and three visits, random rules on both sides, steps, cancel, plan again, reopen, a second action: about 23,200 designs. Dead from the first day and accepted: 4. All four are strange ones, like a finished visit that must be reopened and finished twice.

## 2. Both sides
**Newly refused beside dcb627bab:** 259 of those 23,200. 256 are dead from the first day or have a trap that people really reach (two begun visits that can never both end). The other 3 name a cancelling action that can never be pressed ("Cancel also closes the job, and Close waits until every visit is Finished"): true words, the owner gains by it. Types of three, 10,100 random designs: 24 newly refused; the three I read rightly. No design that I would call ordinary was lost, with one exception:
- **One winner, the others cancelled.** "Accept a quote only while the job is New, and award the job", "Award waits until every quote is Accepted or Rejected", and Reject is ticked as "cancels the record". It works in practice (reject the others, then accept), and is refused now; without "only while New" it was refused before too. The same for contracts on one machine, where Cancel is ticked. With an ordinary Reject it is accepted.
- This follows from the ruling "a cancelling move is no way to finish", and I do not ask for a change: Customize does not suggest the tick for the word Reject; there is a way on (Rent or Award by hand is accepted, so is a warning); and **this side can be loosened later at any time, the other side never tightened**. If in doubt, strict is right here. The sentence "neither could ever do Accept" is not quite true there; "without cancelling the other" would make it true. The record must list it.

**Dead or stuck designs that are still accepted** (none new, none ordinary from the first day):
- the cancelled visit that nobody ticked: "Close waits until every visit is Finished", Finish closes the job, one visit is cancelled: the others can never finish (N6, listed; the refusal names the cancelled one);
- a visit begun before the job was opened, where "Open" waits until every visit is Planned: a trap by the order of work;
- a ring over three types that is dead only by the order of work, and a whole and its parts together with a third type (listed): 11 of about 2,100 dead ones in the random designs of up to three types.

## 3. The sentence
It names the action, its linked step, the rule and the stages, says that with two open records neither could do it, and gives two ways out. I tried both: without the step it is accepted; with the rule as a warning it is accepted. It does not name "only while the job is open", and need not: the other two are the cause.

## 4. Work, not the clock
The counted work for 60 types is the same to the last unit as before (81,000 to 146,000 of 1,000,000; 540,000 with two double links): the second walk is made only when the first finds somebody stuck. 0.2 to 0.5 s here. The test now asserts the count and passes; no clock is left in it.

## 5. The packet's truth test
Better, and good enough. The first truth has the code's new idea (count with and without) and still asks from the same two starting places, so it is separate code, not a separate idea. The second, `lost`, is another idea: a stage nobody comes to any more is never accepted. I ran the new test against the old walk: the first truth is red in all three tests, and the second alone is red too. The visit's own actions now have rules in the drawn designs.
Control `facts-one-could-before`: green as it is and red with its change, for the declared reason (I ran both). It is red at "Deliveries": the case "Bills" has a "Reopen" on the order and was refused before too, so it proves nothing new; take Reopen out there if the test is touched. Its original text occurs once; so do those of the 29 others of the packet, and every named test exists.

## 6. GENERAL RULE
The check judges the WHOLE design, not only the change being saved: `apply.ts` asks it of the final design at each save, and the compiler asks it of every design it compiles, recorded ones too. That is allowed today only because the rule over many is new in this packet: no stored design has one, and designs without one get the answer of the base word for word (round 3; that code did not change). Work is counted, so a stored design gets the same answer on every computer.
**From the day it is live it may only be loosened.** Write this one sentence into the record and beside `manyWaitProblem`, where the next lane reads it.

## Still to do in the record (the lane is still at it)
The two sentences of round 3; the "one winner" case; "none was accepted" only for what is measured; the control's result, the Status line, the gates of this round, the count of controls (30); the claim's range up to the last code commit.

## Join notes for 262 (BOOKING-EDGES-1, GREEN-TAG-1, FACTS-1, STEPS-1, on 261)
Those of round 3 stand (FACTS-1.r3.md, "Join notes"); the record holds only part of them. Changed or most important:
1. **The hold given to the walk** must be written anew from BOOKING-EDGES-1's `stepDoes`, `stepOutcome` and `takesAnew`; `holdSteps` is gone there. A step with `keeps: true` holds, and does not give back. An empty stand-in compiles and accepts dead designs. Leave out moves marked `retired`.
2. **Join it into `mutualWaits` with `older: false`,** in the list before and the list after; export `mutualWaitUnchecked` over the same walk. BOOKING-EDGES-1's list lets through what was there before by comparing the SENTENCE: a changed word in this packet's sentences would then count as new. The compiler refuses everything with `older: false`; so the first design that is live with this rule fixes the check for good.
3. **`goOn` and several steps:** the walk is ready; `doneByOwnStep` and the older pair walk are not (they read the first step, and take a `goOn` step as a wait).
4. **Numbers on 261 (42eb8f773):** readers 172 to 175 and 179 are taken; 176 to 178 are asked for by RETURN-CREDIT-1 (joins 261) and by BOOKING-EDGES-1; 174 is not free for this packet. This packet's reader goes above GREEN-TAG-1's 183 to 185; STEPS-1's 186 above it. Migrations: 0260 is taken on 261, 0261 is RETURN-CREDIT-1's; BOOKING-EDGES-1's two, GREEN-TAG-1's two, STEPS-1's and this packet's one follow, this one after GREEN-TAG-1's.
5. By hand with 261: app-server, surface-composition, surface-runtime, projections, ai-draft-kinds, apply/shared, linked-step, inventory-posting-service, module-runtime-interpreter, record-writer-transaction, semantic-operation-gateway.
6. After the join run `record-wait-truth`, `record-wait-ring` and the new test in `record-facts`; add one design with `keeps`.

## Not verified
PostgreSQL, clicked pages, the lane's gates (still running), full CI, the whole of `test/unit/record-facts.test.ts` (one test of it was run). A whole and its parts: by the packet's test and by pure functions.
