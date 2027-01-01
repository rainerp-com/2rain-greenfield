Verdict: REVISE
23f2d0a75b97644fe7da0080af7732a90f9c6c71

**STOPPED before the end** (handed over, 1 January 2027, by a message from the session "Team structure session recovery"). REVISE rests on must 1; the list of what was not reached is at the end.

**For the owner.** 1. The general way holds in nearly all I tried: what ended stays ended, and our next version makes the same design.
2. One thing hurts: a calculation of the company's own that fills in an amount can be ended. The old amount stays, and is booked although pieces or price changed since.
3. Nobody can press it in the real sign-in yet. No question is yours.

RAN = pressed here. READ = read in the code. Scripts and tests: `CHANGE-1-S1/`; `EXPECT.md` was pushed before the first press.

## Must
1. **Ending a calculation leaves an old amount that is then booked (RAN on PostgreSQL, `block-money`).** Own type, amount = pieces x price by `saveLogicBlock` with `uses`, and a posting rule on the amount. With it: 3 x 10.00 = 30.00, booked 30.00. Ended by `declareLiveChange` (drafted, approved, live): a record of 2 x 10.00 changed to 3 pieces keeps 20.00, and 20.00 is booked. A new record has no amount and its booking is refused in words. `taken-off.ts` says `saveLogicBlock` holds only `check`, so "holds no money" is not true for this form; `addDerivedValue` is refused as money, and the design leaves calculations to slice 6.
   *Cure (not tried):* `saveLogicBlock` also holds `money` where a use of it `sets` a field. *Test:* `block-money` prints and does not assert the harm; turn it into "is refused when drafted".
   Beside it: saving the same calculation again without its uses is drafted today as well (RAN up to the draft, not live), so that older way may have the same gap. What the approver reads at the ending I did not establish.

## Should
1. **Two links of one name (RAN, `sixty`, design 19).** A link "Belongs to" given the other form "Goes with" goes live although a later link of that type is called "Goes with". My second way refuses the later one as a name that is taken. For a field the same is refused. It was the one difference in sixty; the script ends a design at its first difference, so the next version was not compared there.

## What was run
- **Sixty designs by chance (RAN):** 270 changes added, 150 ended, 148 endings ended, 28 other forms, 181 refused. 59 agree after every step with my second way, and with our next version to the byte; some also with a version of ours that has one type more. No role could press more of what was there.
- **All 130 kinds (RAN, `backs`, design only):** ended, its ending ended, ended again; its own way off and its other form, each then ended. Two cases could not be made by the script (`declareOpenItem`, `declareOpenItemApplication`). Roles, closed actions and people outside coming back are refused. What returned to "may do everything" were the actions that the change itself had made.
- **Something still named that is gone (RAN, `dangling`):** none, in the same cases but those two.
- **The landing (RAN, `digest`):** each kind's worked case, made and replayed by the old code (0f28da3051) and the new: 131 lines, no difference. The four mended faults are not in these cases.
- **Time (RAN, in the isolated worker, our whole design):** 20 changes behind it 7.1 s, 60: 11.6 s, 100: 15.6 s. The limit is 90 s. With endings among them: not run.

## The 13 musts
- 1, 2, 3: cured as far as `sixty` draws them (RAN). 4: refused alone, in a set, and `leaves` (READ, `#liveChange`, `patch.ts`).
- 5, 6, 7, 10: a cure stands in the code (READ); not pressed in a case of my own. 8, 9, 11, 12 are slice 2. 13: slice 1 refuses by the two designs (READ; RAN in `backs`); the rest is slice 5.

## NOT CHECKED, for whoever goes on
- On PostgreSQL with records: a stage, numbers, files, history, a must that comes back over records that lack it, a step back, an upgrade, two people at once.
- **Another form that gives saved values another meaning:** a field with another currency, number of decimals or type, another target of a link, other choices. Not tried; I would begin here.
- **After a posting rule ended:** whether its stages, or its whole type, can then be ended, so that what was booked has no way back.
- Approver's words when a check goes (`guardMove` with `signed`, `declareKeptWhile`); `limitBookingStates`; a workflow that is under way; the assistant; a link closed for a role whose closing form and "no" end one after the other.
- None of the lane's own tests or controls was run again. RULE ZERO: no breach seen in what I read.
