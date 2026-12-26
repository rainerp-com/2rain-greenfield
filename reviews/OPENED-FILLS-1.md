Verdict: ACCEPT
6b744c6f064fcb7afe9d269f1198e4ab47f38cf8

Second read, code only, no test was run: `git diff 2c1002e7d 6b744c6f06`. Both blocking points of the first read are cured. No new blocking point.

## The two cures
1. **The plan and time on the tasks: cured.** `begunBelow` (`module-runtime-interpreter.ts`) asks for time, stopped or running, on the lines that have a clock and on the open work the owner chose. It asks only for work the mark could stand on: a "not before" day gone by, no fixed day, not started. That is three statements for each link of a planned type, never one for each job. The time is read under the reader's own Time permission for those records; where it may not be seen, or there are more than 20,000 such records, no mark is said. Hours taken off stay as they were, and the approver of the choice reads both.
2. **The older choice keeps its meaning: cured.** `clockWorkOwners` leaves out the record the type is a line of, so one choice is listed once, and "only while its Job is Open" is set, changed and taken off as before, to the same bytes. A circle of two or more types is refused in words by the compiler, in either order. A design without the new choice is not touched.

## The tests
- Red without the cures: the unit tests for the older choice (two offers, other sentences) and for the circle (it was applied before); the PostgreSQL test for a clock on a step (the mark stayed), its hour, its archive, and time that may not be seen.
- Nothing else in product code changed. The rest is one decision file for the language coverage and two test helpers that import the same names from files without a database.

## Filed (no round)
- The mark looks one level down. Where time on a job goes on its tasks and time on those tasks goes on their own lines, a clock on such a line does not take the job's mark away. Following the choice from type to type, as the circle check does, would cure it.
- The record does not name the two cures and still says BUILDING; the lane fills it in with its gates.

## To run at the join
The list of the first read below, with `work-plan` and `opened-fills` (unit) first, and `check:language-coverage` for the new decision file.

---

# First read (2c1002e7d, REVISE), kept as it was

Verdict: REVISE
2c1002e7d058e3b0871825538ef98313a52f2255

Code review, read only (no test was run). Diff read: 610cd3762 with PROOF-3 fed57069a merged, against 2c1002e7d. Two blocking points, both small; (5) and the yes/no have none.

## Blocking

### 1. The plan says "nothing has begun" while people work on the job's tasks (behaviour; parts (3) and (4) together)
- Where: `packages/postgres-provider/src/module-runtime-interpreter.ts:16405-16447` asks seconds and running clocks for the planned type alone; `packages/postgres-provider/src/work-plan-read.ts:322` makes `begun` from that; `packages/canonical-model/src/work-plan.ts:530-537` sets the mark.
- Scenario: Jobs are planned by hours and have a clock; their Tasks have one too. The owner ticks "Job: time goes on its Tasks while one is open". A job has a "not before" day of last week, stands in an agreed stage and has two open tasks. Ana presses Clock in on the job, is sent to "Paint" and clocks in there. The plan still says of the job: "Its “not before” day has passed and nothing has begun". It says so after five hours of work too. Before (4) her clock stood on the job and the mark would have gone, as the lane's own test in `work-plan.test.ts` shows. With (4) on, the job's own clock is refused while a task is open, so the sentence is wrong for every such job.
- The same false sentence stands without (4) wherever the lines of a planned type are clocked.
- Cure, either one: (a) for a planned type whose work is clocked on what belongs to it (`openWork` of its Clock in, and its lines with a clock), ask seconds and running clocks of those records too, only for the mark, and count "may not be seen" as begun, as is done for the record itself; or (b) leave the mark out for such a type (`begun: true`), and let the text of the plan say it. The hours taken off may stay as they are: the plan's approver already reads that hours on lines are not taken off. But the approver of (4) should read it as well (`clock-stage-words.ts:95` names pay rates and billing, not the plan).
- Test: a planned job with (4) on, a passed "not before" day, and a clock that runs on its task: no mark.

### 2. An existing choice of the clock is taken for the new one where the two types link both ways (behaviour; an older choice can no longer be changed)
- Where: `packages/customization/src/apply/declare-clock-stages.ts:51-57` tries `clockWorkOwners` before `clockStageOwners`; `packages/canonical-model/src/clock-stages.ts:236-265` does not leave out the record the type is a line of; `change-kinds/declare-clock-stages.ts:57` then lists two offers with the same `entity` and `of`.
- Scenario: Tasks are lines of a Job, both have clocks, and the Job has a link "Current task" to one of its Tasks (`addLink` admits a line type that has a list, a page and a text). For the clock of Tasks, `of: Job` meant "only while its Job is Open" since CLOCK-FIX-1. Now the same patch writes "time on Tasks goes on its Job while that is Open": clocking on a task is refused, the opposite of what was asked. A rule set earlier cannot be changed or taken off either: an empty list answers "does not go on its Job, so there is nothing to take off", and the old rule stays. A saved draft of the old kind means something else when applied.
- Cure: in `clockWorkOwners` leave out the record that `entityId` is a line of (every owner `clockStageOwners(definition, entityId)` gives). Then one `of` has one meaning, and nothing else changes.
- The same shape between two types that are no lines: A's time goes on B and B's on A, each linked to the other. While both are open nobody can clock in on either. `openWorkProblem` should refuse it in words, as it does for a stage at which no clock starts.
- Test (unit): the shape above, with the old patch applied and taken off to the same bytes; and the two-way choice refused.

## Looked at and found right
- (5) one transaction: `#invokeOpening` takes the follow-up key first, then the booking, then the ordinary create, the same order as a Return; no new lock. The same press twice answers its receipts; a second person's press meets a booking that is no longer held. The unit is found by the booking's own ID, not "the live one".
- (5) other ways to confirm: a set or kit is refused by the compiler and not offered. A linked step only does Hand over or Return, so no action can press Confirm silently. The assistant names the opened record before the yes and is refused without it. A workflow goes through the same door. Cancel and an exchange before the hand-over: the record stays, none is opened for the other unit, and the approver reads both. Taking a return back still looks at the Return's record only.
- Rights: who may not add the record confirms nothing (tested, and the booking is still only held). Who else has the unit is named only to a reader of those records. The page of a job names only the open tasks the person's own list gives; the writer's refusal names none. The plan does not say the mark where time may not be seen.
- (4): refused before anything is written; a clock that runs goes on; a task that was archived is not open; time cannot stand twice. Pay and billing are said to the approver.
- Company and day: the plan's today comes from the calendar's zone; the clock's question is asked with tenant and environment. Readers 240 and 241 are asked only by a design that uses the parts; taken off, the bytes are the same.
- Real sign-in: `addLinkedStep`, `declareClockStages` and `addWorkPlan` stand whole in the list that waits for its own review; no row is needed.
- No trade's word in product code. The tests press the real doors and fail without the code. The one control fits.

## Filed (no round)
- Tasks whose own clock depends on the stage of their job, together with (4): at a job stage outside that rule neither the job nor its tasks take a clock. It is refused aloud on both pages; the approver could read it.
- A press sent again after its clock was already stopped, with a task added meanwhile, gets the question instead of its first answer. Nothing is written twice.
- Where no page or name can be shown, the job keeps its Clock in button and the writer refuses; its sentence says whom to ask.
- For the owner's choice, as the record asks: a check for the other unit at an exchange before the hand-over is a second choice on Exchange, not a fault here.

## To run at the join
- `opened-fills`, `clock-open-work`, `work-plan`, `proof3-long-run`, `proof3-cured`; the older files of GREEN-TAG-1, UNIT-EXCHANGE-1, booking sets, CLOCK-FIX-1 and LINE-HOST-1.
- Units `opened-fills`, `declare-clock-stages-customize`, `line-host`, `plan-dates`, `starting-values`, the company-rule pins; the control `of-confirmed-in-a-set-opens-nothing`.
- Readers 240 and 241 against the other lanes of the batch; shards 594 to 597 packed anew.
