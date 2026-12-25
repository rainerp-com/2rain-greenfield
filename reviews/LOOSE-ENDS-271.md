Verdict: ACCEPT
2f7b333ac81c5e8d86ca2b9100045e127a0375f1

# Round 3, at 2f7b333ac
By reading only; nothing was run. The whole difference since 719bce40f was read. The tip 6db4dba73 was read too: it changes the record alone, so it is accepted as well. **B1 is gone. No blocking point is left.**

## B1, against the list of round 2
- **0:30 at a neutral Ready for pick-up is 32.00 again.** `stageIsOver` says over only for a stage that only cancelling actions reach, a last stage marked Blocked, or a last stage marked Success. Neutral, "Needs attention" and unmarked ends take time.
- **Engine moves are counted,** both as a way on and as a way in (`stageMovesOf`). A slip's Ready, left only by Post, is not over; Taken is.
- **One meaning.** What Customize offers (`stagesOf`) and what the database is told (`overStagesOf`) call the same function with the same first stage. The database gets the first stage from the default of the stage column, which the compiler fills from the lifecycle's first stage. No choice an owner made before is refused now: the new meaning is only narrower there.
- **Tests:** a type marked in part (neutral and "Needs attention"), the engine's move, the first stage, and on PostgreSQL 1,800 seconds at a neutral Ready.
- **Control `le271-over-is-guessed`** puts the old guess back; its text stands once and it turns the test of the partly marked type red with the right words.

## Did it open a clock that must stay shut? No
| Stage | Database |
|---|---|
| Closed, marked Success, no way on | shut |
| Cancelled, marked Blocked, or reached only by cancelling | shut, also where it can be brought back |
| a line of either | shut |
| Received, marked Success, reached only by the engine | shut (round 1 missed it) |
| Closed or Cancelled with no mark and no cancelling action | open, as on the base: the design does not say it |

## Smaller points of round 1
1 done (a stage not known is no longer called a last one). 2 done ("make a new Job"). 3 done: the merge still stops, now as `timeUnapproved` with a way out (press the button once, bill by hand what it leaves, archive the record), and the test walks it to the end. 4 done. 5: rule, advice, limits and the count of twelve are right at the tip.
The restated SQL gained only that one reason. All 157 controls on files this lane changed still find their text exactly once.

## Left, not blocking
1. The page does not know the first stage (`clockStageStop` gives none). So it offers Clock in at an unmarked cancelled stage that can be brought back, and the database refuses the press in words (the record says so). The other way round, not in the record: a FIRST stage marked Blocked that a cancelling action returns to shows no button, though the database would take the clock. Rare; pass the first stage to the page when that code is next touched.
2. No test shows that the database really gets the first stage. If it did not, a clock would open at an unmarked cancelled stage that leads on, and every test would stay green. One case: such a stage without the mark, refused on PostgreSQL.
3. The record still has `@@CONTROLS@@` and `@@GATES@@`. Before the join: nine controls of this lane, five `ws1-`, twelve that follow, with their results.

## For the join, new
`record-merge.ts` (web), `record-merge-references.ts` and the list of reasons in `require_record_archivable` have an eighth reason. A lane that adds one of its own needs the next place in that list.

# Round 2, at 719bce40fc5deccd2591f7fca21d728762dc0e4e: REVISE

By reading only. **There is no repair to judge yet.** Since 0acd4b73e one commit was added and it changes the record alone (`git diff 0acd4b73e 719bce40f`: 1 file, docs/execution/packets/LOOSE-ENDS-271.md). Its "code final" is the end of the lane's FIRST round: it was written before the lane had the note of round 1. The tip 40e3190c3 only merges that note in; it changes no file either.
- **B1 is open, unchanged.** `overStagesOf` is the same text: a neutral or "Needs attention" last stage counts as over as soon as another stage is marked, and the engine's moves are not counted. 0:30 at Ready for pick-up (32.00) is still refused. No test of a type marked in part, no control against the guess.
- The new record writes the guess down as the rule ("any other last stage not marked in progress, if the type's stages carry marks at all") and tells the owner twice to "mark the stage as in progress". Customize cannot do that to an existing stage.
- The smaller points 1 to 4 below are open. Point 5 is half done: the record has limits now; results of controls and gates are still placeholders (`@@CONTROLS@@`, `@@GATES@@`).
- The record counts eleven older controls that follow, then names twelve. Twelve is right: eleven to 0304, one in `role-reads.ts`.

**Correction to my round 1.** I wrote to leave the owner's own choice as it is. The note to the lane is right instead: one meaning for both. `stagesOf` too treats a neutral last stage as over, so Customize never offers Ready; an owner who limits the clock to New and In repair could not add Ready, although the database would take it. Repair `stageIsOver` once, used by both, with the engine's moves.

**For round 3,** what must be seen: Ready (neutral, and "Needs attention") takes a clock and is offered; Closed (Success) and Cancelled (Blocked, or reached only by cancelling) refuse, also for a line; a Ready stage left only by "Receive stock" takes a clock; the first stage is never closed by a cancelling action; a control that turns red when the guess returns.

# Round 1, at 0acd4b73e391bde0d85c21ac4c6b0d15b40596eb: REVISE
By reading only: no test, control or compile was run. Base 50bda0f31, the lane's seven commits. One blocking point (RULE J). The other repairs are sound.

# Blocking
## B1. A last stage without a "finished" mark is refused on a guess
`packages/canonical-model/src/clock-stages.ts`, `overStagesOf` (about line 88) and `stageIsOver` (about line 56).
The last commit frees a type only if NONE of its stages carries a mark. As soon as one stage is marked In progress, Success or Blocked, every stage without a way on counts as over, also one the owner left Neutral or marked "Needs attention". That is read from the shape of the design, not from a mark. `bill-stages.ts` says the same of such an end: "cannot be told from a finished one and is billed as before."

**Example.** Jobs: New (neutral), In repair (In progress), Ready for pick-up (neutral), Cancelled (Blocked); actions Start, Finish, Cancel. Today a technician clocks the last test at Ready for pick-up: 0:30 at 64.00 = 32.00. With this branch:
- The clock is refused. The page says "No action leads on from Ready for pick-up, so record the work on another Job". Followed, the 32.00 lands on another customer's job. Not followed, it is not billed.
- The record names two ways out. One does not exist: "mark the stage as in progress". Customize writes a mark only for a NEW stage (`apply/lifecycle.ts` 411 and 894). Only adding an action helps.

**The same function also misses the moves an engine makes.** `stagesOf`, behind the owner's own choice, counts them (`engineTransitionMoves`); `overStagesOf` does not, though the record says "the same meaning". Example: a receipt with Draft (In progress), Ready, Received, without Reopen. "Receive stock" leads on from Ready, but it is declared only in `documentPosting.state` (`apply/lifecycle-receive.ts`), so Ready counts as over:
- "No action leads on from Ready" is untrue while that button stands on the page.
- Customize offers Ready as a stage for the clock. An owner who ticked exactly Ready is refused by the database all the same.

**Smallest repair,** in `overStagesOf` (and, see round 2, the same meaning for the owner's choice):
- Over means: `stageCancels(...)`, or nothing leads on AND the stage is marked `success`. The `marked` test then goes.
- "Nothing leads on" also counts the engine's moves of that type, for both halves.
- The designs our own builder makes (Closed = Success, Cancelled = Blocked) stay cured, so S21 stays cured.

**Tests:** in `time-correction-words.test.ts`, a type with one stage In progress and a neutral end, the same with a "Needs attention" end (both take time), and a Ready stage that only an engine moves on. Plus one control that puts the guess back: today nothing goes red when it returns, because only a type with no mark at all is tested.
Correct the record's sentence about the way out, and say there that an unmarked end still takes a clock.

# Judged one by one
| Repair | Fault real | Smallest | Stops work of today | Red without it |
|---|---|---|---|---|
| (a) words of a correction, Add time, the button | yes | yes | no | yes |
| (a) merge, both SQL lines | yes | yes | no, it frees | yes, two controls, one each way |
| (b) old mark-up table | yes | yes | no | yes |
| (b) waiting step that makes a record | yes | yes | only who sees just their own | yes, two controls |
| (c) clock on a finished job | yes | no, B1 | **yes, B1** | yes |
| (d) five short controls | yes | yes | no | by reading, yes |

**The clock, (c), apart from B1**
- One writer (`time_apply`) stands behind page, stale page, step, assistant and API. The stage is read under the locks already held, the line's record too. A race is tested.
- A repeated press gets its first answer. Clock out never asks, so a clock that runs over the closing can be stopped. Corrections are not asked either. After reopening a clock starts again.
- A line's own stages carry no marks and cannot cancel, so they never refuse by themselves.

**The merge, (a), worked at 64.00 an hour**
| Case | Button | Merge |
|---|---|---|
| 2:00 billed 128.00, 2:30 after closing | bills nothing, says "by hand" | goes |
| 2:30 stated before closing | 32.00 | stops |
| 1:00 never billed, corrected to 1:30 after closing | nothing | goes |
| 1:00 never billed, untouched | 64.00 | stops |
| two entries on one line, one corrected late | nothing (all must be approved) | goes |
`time_approved` uses the same seconds and the same two causes as `isApproved`. What is billed does not change; only words and the merge do.

**Restated SQL.** All three bodies were compared with 0303, their last text: only the named lines differ, no guard is lost. The new function is revoked from PUBLIC. No other lane of the wave restates any of the three.

**Short controls.** Same broken line, each text found once, same reason. The two price tests give 900.00 and 1,000.00, and 1,400.00 - 1,000.00 = 400.00, by hand. What is lost: nothing now shows that the two whole shops themselves notice the slip. That is a fair price; say so in the record. The re-pointed older controls keep their mutation, and none is left on the replaced bodies of 0303.

**Company B.** The release is unchanged to the byte. New for everybody: one sentence for the approver of a shown price, and the words of the clock's stages. (Corrected in round 2: the pin `words` that moved is the assistant's guide to the clock's stages, not the approver's sentence.)

# Smaller points
1. `surface-composition.ts`, `correctedRecordWords`: a stage that is not known (hidden or empty) becomes null, and then "This Job cannot be approved again" is said as a fact. Not known: keep "billed only once it is approved again".
2. `clockOverSentence`: "record the work on another Job" invites hours on the wrong customer, also where B1 is right. Better: "make a new Job for it".
3. If the history does not show the approval, the button now says "bill that time by hand", but the merge still stops for ever (`since IS NULL` counts as approved). Name it under Limits.
4. A cancelling action that leads back to the first stage ("Call off", Scheduled to New) makes New a stage that only cancelling reaches: no clock on any new job. Bookings already refuse there. Leave the first stage out if it is cheap, else name it.
5. The record still says "BUILDING (design)": no results, no list of controls run, no limits, no word on the pin that moved. `time_approved` rests on the test clock and the real clock being one; true outside tests.

# For the join
- `docgen-time.ts`: BILLED-STANDS-1 and MONEY-ASKS-1. `surface-composition.ts`: BILLED-STANDS-1, SHOP-STOCK-1, SMALL-GAPS-271. `serving-gateways.ts`: SHOP-RESULT-1, SMALL-GAPS-271, FIRST-PAGE-1, DROP-SHIP-1, PAPERS-LINKED-1, SEVERAL-UNITS-1.
- `line-host.test.ts`: SMALL-GAPS-271 also changes it; keep this lane's last lines (0.50, refused).
- `company-rule-pins.json`: SECTIONS-ONE-BILL-1, BUDGET-CHARTS-1, BOOKS-MONTH-1, SALES-TAX-T4A: make it again, never pick a side. Count CLASSIFIED again. Migration number 0304 is also used by at least twelve other lanes.
- MONEY-ASKS-1: a time line kept as "not billed again" still counts as standing in `time_still_due`, as in the button. One joined test: such a line, its time corrected upward, then the merge.
- After the join run every test that starts a clock: a test of another lane that clocks on a Closed or Cancelled job turns red here.

# Not verified
That the controls go red and how long they take; the schema snapshot and ci.yml were not read line by line.
