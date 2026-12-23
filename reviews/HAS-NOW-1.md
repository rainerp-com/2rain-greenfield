Verdict: REVISE
03faf1caf7a819bb314ff5e058ff30dae93e5c88

HAS-NOW-1, review round 1. Read: the lane's own commits de21d661d to 03faf1caf and merge ee85e8b37, against BOOKING-EDGES-1's 0262 and BATCH-260. The branch tip 38eda4fe9 adds the record only; the record says itself that gates and controls are not finished. Two blocking defects, both lock-outs in `record-finish.ts`. The table, the triggers, the reader, the migration and the page rights are right.

## Blocking

**B1. The check does not know what the engines do next, so it refuses steps that finish nothing: a bill cannot be issued while the unit is out.**
`packages/postgres-provider/src/record-finish.ts:52-84` (`edgesOf`, `finishes`) takes an engine's moves only from `effect.moves`. Most engine actions never fill that in: `customization/src/open-item-role.ts:213` (`toCore`: issue, void, apply), `apply/lifecycle-receive.ts` ("Receive stock"), send back, take, put back. Their edges are known only through `engineTransitionMoves` (`canonical-model/src/engine-transition-moves.ts`). So a stage from which only an engine leads on looks like the end.
- Measured: I compiled the owner-built receipt of `resource-allocation-writers.test.ts` (money owed, books a Bay) without its stage limit and asked the lane's own functions. 252 actions, 70 of an engine, 5 declare moves. Issue, Draft to Open: `finishes = true`, and refused by a Bay in use. Open to Settled also reads as finishing, though Void leads on from there.
- Story: a hire is an owner-built type with money owed, and it books a loader. The loader goes out on Monday for 60 days. On day 21 the office presses Issue. New answer: "Issue cannot go ahead while this record has an open booking: Loader (in use). Cancel or return the booking first." The hire cannot be billed until the machine is back; if it was issued before, the customer's full payment is refused in the same way (Open to Settled runs the same check, `open-item-capability-executor.ts:1256`). Before this packet both worked.
- The same with ordinary actions: "Arrive" on a delivery whose only next step is the engine's "Receive stock" is refused while somebody is clocked in on it.
- Fix: `edgesOf` also reads `engineTransitionMoves(catalog)` (the list derived from the binding each engine runs), beside `effect.moves`, matched by record type and state field. An engine that is still not described must count as "leads on": a miss, not a lock-out.
- Test: unit, `finishes` false for Issue and for Settled on a compiled open-item type, true for Void; and one PostgreSQL case, Issue with the unit out succeeds. Plus a control that takes the engine list away. The present unit test builds an engine by hand, so it cannot see this.

**B2. "Give it back first" may name an action that is refused itself: two actions send the person to each other for ever.**
`record-finish.ts:102-140` (`giveBackAction`) checks that the other action leads to an end, not that it would be let through.
- Measured with the lane's own `mustGiveBack`: a hire took a loader (Start) and then a trailer (Add trailer). From "Both out" there are two ends, "End, loader back" and "End, trailer back". The first is refused: "Press End, trailer back first". The second: "Press End, loader back first". No action of the record is left. Before, either one closed it.
- Second way to the same place (read, not run): after an exchange the hire has loader 2, while its link names loader 1. Once the booking is returned nothing stops anybody from archiving loader 2. Then "Drop" says "Press End first", and End is refused as `unavailable`, because an archived linked record is not read (`linked-step-runner.ts`, `readMoveTarget`).
- This contradicts claim 5, "Nobody is locked in".
- Fix, small: a way back counts only if (1) it does not itself finish the record while another step hold stays that it does not give back, and (2) the held record is not archived (`record_hold_value` can say so as `canEnd: false`, which today only a clock uses). Otherwise the record finishes as before.
- Test: both cases in `record-finish.test.ts`; a control that drops condition (1).

## Should be decided in this round (not silent, has a way out)
**S1. A forgotten clock.** Ana clocks in on job 12 on Friday, forgets it and is away three weeks. Close and Cancel are both refused, nobody can stop another person's clock, and Archive is refused as soon as a live invoice or any other record links to the job (`assertNoActiveDependents`). The only way is to close Ana's account, which ends her sign-in (`retireAccess`). The page names none of this. For a person who left and whose account is closed it is right (`canEnd`). Smallest right fix: a clock open longer than the business's own "flag open after" hours (`timeClockRules.flagOpenAfterHours`, 12 by default, already read as `stale`) no longer stops the record. At least the sentence must name the way out, and claim 5 must not say "Nobody is locked in".

## Lock order (judged by ADR-0094 point 9: existing line, then company, then header, then new lines)
Right. The brief's sentence "header before line" changed no code. The lane adds no row lock on any record; the one `FOR UPDATE` in its diff is 0262's body, copied unchanged. Its new statements lock only a row of `record_holds`, after the engine's own row. The booking engine still takes lines before headers (0056). `record_has_now` reads lines without a lock, which is safe: a hand-over on a line also locks the header, and clocking in takes the header FOR SHARE.
- `docs/design-notes/BLOCK-GAPS.md` (cause 7, and question 11 of the list for a new block) says "header before line". That is older than this packet, and wrong. Correct it at the join, or the next lane builds it.
- No test has two people on one record's line and header at once. Worth one case.

## Small points
1. `record_hold_own_move`: the "not ends" branch still updates pointing rows (`seen_xid`). It means nothing there, and makes a clock-out wait for any move of the job. Add `engine_id IS NULL` there too.
2. The race test "closing against clocking in: never both" does not check that. It passes when both succeed, because clocking in after the close is allowed. Check the order, or rename it.
3. "Two people take one unit" is decided by the older booking engine. No control of this packet belongs to it. Say so.
4. A "Reopen" action, or any action that leads on, turns the whole question off, without a word in Customize. It is a recorded decision and a miss. The record should say it in the owner's words.
5. A stolen unit: before, Close worked with the booking left out. Now only Return does, and that says it came back (Archive refuses a live booking). List it, with the advice to put the unit in a "Lost" stage first.
6. Page: a technician who is booked and clocked in on one job is shown once, as the booking, while Close speaks of the clock. And "Job 7 has it" is said of a person.
7. The confirmation and an approval request do not say the refusal beforehand (listed by the lane). An approver can approve a close that then fails.
8. Selling or retiring the UNIT itself while somebody has it is not asked. A miss; list it.

## Every way a thing is taken or given back (my own list, from the code)
- **Covered by the triggers:** hand-over, return and exchange in the booking engine; sets, classes and their members; pools; an imported booking in use; a correction; a linked step that hands over or returns; clocking in and out (`time_apply` is the only writer). Out of service counts for nobody. Right.
- **Covered by 0262:** a linked move, an exchange passed on, cancel, archive, the customer's answer (tells the hold, does not ask the question).
- **Not covered:** a serial or lot number taken by a slip; stock held for a record; money held; a unit moved by hand into "Out" (nobody has it).
- The brief asked for the serial number. The lane says why not (a built-in part cannot be told from a lent one, and refusing would lock ordinary jobs). I agree, but it is a cut of the brief: the orchestrator should accept it in words. "One answer for every block" is not yet true.
- The customer's answer still closes a record with a unit out or a clock running. Listed, a miss.

## What holds
- Undone, cancelled, archived, rolled back: no row stays that counts. A pointing row is believed only while the engine's own row is open, so a leftover row holds nothing. A merge is refused while either is live, as before.
- Exchanged, and exchanged again: the old row closes and a new one opens in the same statement.
- One block gives back, the other keeps: both rows are separate; right.
- Records from before: filled in from the engines' rows; the statement can run twice. Existing rows pass the new checks.
- Rolled back to an older design: a role without Return, a block without Clock out or a link that is gone stops nothing. No compile check, no digest and no bytes change, so the GENERAL RULE is not touched.
- Page rights: the holder's name and times need that record's read and its bookings or time list; else only "is held". Company is respected.
- Grants: none added. New functions are revoked from PUBLIC. `record_holds_of` keeps 0262's body apart from the marked lines.
- Controls: all 176 that name a file this lane changed have their text exactly once, no double names. The ones re-pointed keep their mutants. None mutates a function body of 0262 that 0263 replaced.

## Join notes (after BOOKING-EDGES-1, GREEN-TAG-1, FACTS-1, STEPS-1)
- Number: must stand after 0262 `record_holds` (0264 in batch 262) and after GREEN-TAG-1's `opened_record_holds`. GREEN-TAG-1 still carries its own copy of the first (its 0261) and creates both functions this packet replaces: drop that copy, never let it run later.
- Were an old `record_holds_of` to win, every finishing move would fail loudly (the answer has no `who`).
- GREEN-TAG-1 and FACTS-1 each bring `record_open_clocks`, a second way to ask for running clocks. Make both read `hasNow`, or say which one a rule uses.
- STEPS-1: `giveBackAction` reads only the first step over a link. With several steps per action B2 becomes ordinary: judge all of them. A closing action that itself returns the booking on its OWN record must not be refused, because the check runs before the steps.
- `test/helpers/block-pairs.ts`, BLOCK-GAPS counts, `CLASSIFIED`, shard 276, schema snapshot: regenerate, never merge.
- The "original" text of `requireBookingsReleased` moved (`blocked.open`): older controls follow this packet's text.

## Not verified
PostgreSQL, browser, the full CI, the eleven controls run red, the four re-pointed controls run red, the snapshot. B1 and the first half of B2 were run as pure functions on compiled or hand-made designs, not pressed in the application; the archived-unit half of B2 and S1 were read. I did not check how each engine's page words the new refusal.
