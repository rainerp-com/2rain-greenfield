Verdict: REVISE
4e512a011b850da079cc8c922640a814b3c8a024

First round. Read: the packet's own commits after the merge 3c5991833, and what that merge resolved by hand. The later commit 5e76be7c9 changes one pinned number in a test; read, nothing to say. "RAN" = run by me in my own folder with node, no database.
One blocking defect, at design time. The run-time half (rights, words, locks) holds as far as reading can show.

## Blocking

### B1. A rule can still leave records stuck, and Customize accepts it without a word
`packages/canonical-model/src/record-hold.ts`, `mutualWaitProblem` / `pairProblem`. The check walks ONE record of each type. `linkedHereIn` is about MANY records, so the check is blind exactly where the new fact is used. The record says two rules that wait for each other for good are refused for `linkedHereIn` too; two plain cases are not.

**(a) The visit that also closes the job.** Rule: "Close on Jobs waits until every Visits record is Finished". Linked step: "Finish on Visits also does Close on the Job". This is what an owner builds who wants the last visit to close the job.
- Job 1 has visits A and B, both Planned. Finish A: its step closes the job, the job's rule finds B Planned, the step is refused and A's Finish is undone with it. Finish B: the same because of A. Neither can ever be finished; with 1 visit it works, so a first try looks fine.
- RAN through `applyCustomizationPatches`, both orders (step then rule, rule then step): applied. `mutualWaitProblem` answers null, `moveConditionProblem` too (the compiler asks the same two). The approver reads only the ordinary sentence. Ticking "Cancelled" as well changes nothing.
- Ways out: archive or cancel a visit that was really done, or change the design by taking the step off. No change takes the rule itself off: `addMoveCondition` only adds.

**(b) A link from a type to itself.** "Part of" on Work. Rule 1: Close waits until the linked Work is Closed. Rule 2: Close waits until every Work that links here is Closed. The part waits for the whole, the whole for the part.
- RAN through Customize: both rules applied. The check skips a type linked to itself (`a === b`). Before this packet only one direction could be asked, so this hole is new.

**Fix expected.** In the one function Customize and the compiler ask:
- (a) refuse a linked step over link L into a move that itself refuses by `linkedHereIn` over the same L (a `warn` stays allowed), or walk two records of the linking type. The sentence names both changes and what to do: leave the step off and close the job by hand, or let the rule only warn. "The last one closes it" as a feature is a later packet.
- (b) two refusing rules over one self link, one in each direction, are refused with the existing sentence.
**Tests.** (a) in both orders and in one change set, by the form, by the assistant and by a hand-made release; `warn` accepted; one PostgreSQL case is not needed once the design is refused. (b) both orders. One expected-red control on the new lines of `record-hold.ts`: today none of the 12 guards them, not even the `waitsHere` lines.

## The questions asked
1. **Five old kinds: same.** RAN old file against new table on 6,000 random designs: 49,450 comparisons of refusal and compiled bytes, 0 differences; 128 comparisons of the old sentences, 0 differences. The SQL and the order of decisions were compared line by line: same. Two intended changes for a person without the read: the lines' answer and the parts' figure are no longer told.
2. **Leaks: none found in the new facts.** Without the read: one sentence, the same whether something is open or nothing exists at all; no type, stage, count or name. A record of another company makes the whole sentence hidden. The Task, the assistant's plan, the record page and the person asked to approve all read `previewMoveWarnings`, with their OWN rights; a linked step passes the refusal made with the presser's rights in the linked record's company. "Try again" tells that something of the record is being changed, no more. Small rest: N3.
3. **`linkedHereIn`.** Everything under this tenant is counted, another company's too. Archived records are locked but not counted. A link moved away or set in the same moment, and a record not yet committed, meet a lock and answer "try again". One added after the lock commits after the close: listed, and the approver reads it. "Nothing links here" is asked on the form and refused unless ticked: right.
4. **Locks: no deadlock.** Everything after the record's own update is NOWAIT. A linked step sees its own changed record. For the length see N1 and N2.
5. **`countedInFull`.** Yes, one person closes what another may not. The form, the approver's text and the refusal all say it. Not known is never "nothing left". The departure from "the server decides with its own reads" is explained in the record and errs to refusing: accepted.
6. **"Does not compile stops the release".** No design Customize can make today reaches it: `moveConditionProblem` refuses first, in words, and no condition is on main. See N5 for the one shape that would.
7. See B1.
8. See "Is the table general".

## Not blocking, most useful first
- **N1. `countedInFull` may be very slow, under locks. Measure it.** `progress_remaining` is asked once per LINE, and each call parses the operation and the query catalog of EVERY release ever activated (0149, `declared_release` loop; both are 0.4 MB in the built-in app). An order with 20 lines in a company that published 50 times parses about 2,000 catalogs inside the write, while the order and its lines are locked. Read, not measured. If it is seconds: ask once for all lines, or refuse in words above a number of lines.
- **N2. No bound on what is locked.** A customer with 50,000 orders: every row is locked (so written to disk) and sent to the server process, and any one order in use by anybody answers "try again". Look first without locks for one that is not finished and refuse; lock only when all look done; above a bound refuse in words.
- **N3.** `partsReads` lists the return but not the return's own LINES, though since RETURN-PART-2 the figure rests on them. A person who may read returns but not their lines is still told the figure.
- **N4. The hidden number of people clocked in has no test and no control** (record: "how many people are clocked in"). Existing tests have one person, whose sentence is the same either way. Add two people, with and without the read.
- **N5.** `moveConditionProblem` skips a retired lifecycle, `resolvedEffect` does not. Should a type with a rule ever be retired, the whole release stops with a bare error instead of a sentence (RAN: such a condition compiles to nothing). Skip retired there too.
- **N6.** Only "Finished" ticked and one visit cancelled: the job can never be closed unless that visit is archived. Not mutual, so the owner's; but the approver's text could name final stages that were left out. Say there too that archived records are not looked at.
- **N7.** "could not be worked out: a line has no quantity or no unit" is also said when an OLDER release asked a read the person lacks. Do not name a cause that is not known; name the line where it is known.
- **N8.** A ring of three types that wait for each other is not seen (RAN). As before for the older rule; list it.

## Is the table general enough?
For another fact of an action: yes in shape, not one row. "Nothing left to bill" needs the two table entries plus: two schema members, `declaresRecordFacts` and its reader, the "once each" key, `askedOf`, the list that chooses the unlowered design in `compiledMoveConditions`, `FACT_KINDS`, `ownCondition`, form, assistant and sentence. Move the first six into the entry itself (`source`, `key`, `reader`).
In the way of BILL-LINES-STAGE-1: its `unbilledLinesRead` opens its own transaction and asks through the query gateway. A fact is decided on the writer's connection, under its locks. It needs a form that takes the client.
Papers and filters: an answer is a finished sentence or null for ONE record, and locking hangs on refuse or warn. They need a value, an answer for many records at once, and a read right kept with the result.

## Merge of GREEN-TAG-1 and BATCH-258
Right. All hand resolutions in source read: both sides kept in `readTakePosition` (numbers, "not again"), the review of a move, `hostWrites` with `attempt`, the compiler's checks, the assistant's steps. 0254 and 0255 are byte for byte 0237 and 0238; `booking_move_open` has no other body after 0205. Still owed, as the record says: `writeTogether` in `commitConfirmedSteps`, `lockedStatesOf` in `openedStagesProblem`.

## Controls
All 12 `original` texts, and those of GREEN-TAG-1 (16) and BOOKING-EDGES-1 (28), occur once (RAN). The 12 take away what they name, by reading. The four re-pointed older ones keep the same mutation. Missing: B1, N4.

## Join notes
- **Order:** BOOKING-EDGES-1, GREEN-TAG-1, this. Take `record-hold.ts`, `record-holds.ts` and `linked-step-runner.ts` from BOOKING-EDGES-1. Carry `waitsHere` into its `typeOf` and `mutualWaits` (new name, answers a list), and B1's cure. Lost, everything waits as before and no test but one is red.
- `move-condition.ts`: BOOKING-EDGES-1 adds the sentence `left`; keep it beside the new ones. `move-conditions.ts` is only a door now: a change to it from another branch belongs in `record-facts.ts`.
- **Numbers.** Operation reader 163 is taken twice (UNIT-EXCHANGE-1 on 258/259, and `OWN_WORK_CONDITION` here); 174 stays above both. 0254 and 0255 are taken on 259 (unit exchange, daily items) and 0254 by HAPPENED-1. GREEN-TAG-1's `booking_move_open` must stay the last body. Shards 265 to 275 clash with 258, BILL-LINES-STAGE-1 and SERVICE-DUE-1.
- **ONE-DOOR-1** (ee1b3d1c7): no shared lines but the imports of the interpreter. Conditions stand in `transitionRecordState`, before `recordMoveAfter`, so both doors ask them. When it later lets a linked move count, `countedInFull` is asked BEFORE that count: decide the order then.
- **HAPPENED-1:** no shared source but `reader-rungs.ts`; its `time-clock.ts` is the model's, this one's the provider's.
- **BILL-LINES-STAGE-1:** `customize-screen.ts`, `ai-draft*.ts`, `index.ts`: one call each, keep both.
- `block-pairs.ts`: rule+stage by "links here" is together only with B1's refusal named.

## Not verified
No PostgreSQL, browser, typecheck or production build. I started the packet's unit file; the machine was too busy and it was stopped before any result. The times in N1 and N2 are from reading. The lane's open gates and the 12 red runs. The lock answers are read from the code and PostgreSQL's rules, not tried with two connections. In B1 the design was run; that the step's refusal undoes the visit's Finish is read (`linked-step-runner.ts`, one transaction).
