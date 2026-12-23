Verdict: REVISE
ad05570fdb73e447675619fb10bb3f30f0134089

Design read: GO WITH CHANGES. Go on building; the publishing script knows only ACCEPT and REVISE on line 1.

Design read, by reading only, against packet/BATCH-263 (088454c48). I also looked at the first code, ff55cfc1a, where it answers a question. Go on building. 1 to 4 are binding, 5 to 9 are small.

## The answers that hold
- **Out without its stock, or stock without the hire: no.** `booking_stock_paired` (0254) checks every booking event at commit, whatever the door, and matches stock to the event by booking, request key, unit, company and time. The step must give the booking and its stock the SAME request key; ff55cfc1a does.
- **Moved twice: no.** The pressed record's receipt answers a repeated press. Two people meet at the stock locks; the second finds another booking revision and is refused. The unique index on booking, phase and leg is the floor.
- **One path:** right. Moving the button's own code into one shared file, with no second SQL, is the way to do it.
- **Lock order:** right for one step. Stock keys before the pressed record, then diary, booking record and unit, then the policy epoch. The second take of the same keys inside the kernel waits for nobody, because the reviewed item and places are compared first.
- **LEDGER-ENTRIES-1 is not needed:** agreed. A unit's transfer writes `neutralTransfer` and no journal entry (0224), so the one-entry rule is not touched. Keep the proof beside an invoice, and add one beside parts taken at cost.
- **Swap, down, held by another, wrong place:** right. The unit is read from the booking and read again under the locks.

## Change before code final
1. **One return, one check (point 11 is too thin; batch 263 just had two checks for one unit).** `#invokeOpening` (semantic-operation-gateway.ts:3082) cannot be wrapped round the pick-up job as it is:
   a. It takes `recordId` and `bookingId` from the press's own input. Here that is the job, not the hire. `before`, `plan` and `takeOver` must get the reviewed step's booking record, booking ID and revision. Else the check is about the wrong record or unit, also after an exchange.
   b. Its keys come from the press's key alone (`openedRecordKey(key, 'record')`). Two Return steps in one list get the same key, so the second check is missing or taken for the first. Use the step's own request key.
   c. Outcome "already returned" must open nothing and take over nothing. The first return opened the check.
   d. The rights to make the check, its lines and its first move are the pressing person's too. Name them in point 4 and ask them at the review.
   e. Prove by COUNTING checks in the database: button only; step only; button and step at the same moment; the same press twice; after an exchange; two steps in one list; a check for that unit already open.
   f. The compiler's refusal in opened-record.ts:347 is lifted for this one case only. A move a customer decides stays refused.
2. **A late press bills too little, in silence.** The step records the moment of the yes. A unit delivered Friday and pressed Monday starts its rent on Monday, and a late pick-up press bills days too many. The page must say the start (or end) with date and time, and the way out: "If it left earlier, record it with Hand over on the booking, with its time, then press this." That works, because "already out" is recorded and moves nothing. Test both directions with exact days.
3. **What the review's trial run leaves behind.** STEPS-1 states that nothing is attested in a rehearsal (linked-step-runner.ts:1226-1236). The stock approval is written by a separate login (`inventory_attest_document`), so it stays when the trial is rolled back, and it is good for 15 minutes. In ff55cfc1a `prepareLinkedSteps` hands a rehearsal a stock approval ID, and `postStepStock` attests whenever it is called. Say what happens to a list with an engine action beside such a step: either refuse that list in words, or run the trial so that no approval stays. Test: after a review without a yes, no unspent stock approval exists.
4. **The approval is asked for while the press holds its locks.** `postStepStock` waits for a second connection with the stock keys and the job's row held. GREEN-TAG-1 already met an exchange that waited for ever for a second connection. Attest before the transaction, as `prepareLinkedSteps` does for the booking (the kernel compares the digest again), or prove with a pool of one and two presses that it ends.

## Smaller
5. Undo: the page must say that Return on the booking ends the hire (it may bill, and may open a check) and that the job itself stays "Delivered". Test: hand over by the job, return on the booking, press the job again. Nothing goes out a second time.
6. A hire with two unit roles, or an app with a step for one of them only: the page says which booked units this press does NOT hand over. Else "Delivered" reads as if all left.
7. Two unit steps in one list: one lock plan for both (design point 5 has it). Add the test of two such lists on the same units in opposite order. No deadlock, one wins.
8. The refusal "Remove that linked step first" goes from `booking-slot-stock.ts`, so a role can become stock while a step already uses it. Test: the change asks for reader 197; a unit that left before the change comes back by the step without stock and without an error.
9. Reader 197 must also be asked for a Return step that only opens a record and moves no stock (ff55cfc1a does). Test that alone.

## Join notes
LEDGER-ENTRIES-1 changes `line-stock-hold.ts` and `module-runtime-interpreter.ts` too, and adds `step-locks.ts`: a list with a unit and an invoice must keep the unit's stock keys FIRST in the plan. MANY-MAKERS-1 and EVERY-LINKED-1 do not touch this path.

## Not verified
Nothing was run. The first code was read in parts only; this is no code review.
