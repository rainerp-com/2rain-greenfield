# OPENED-FILLS-1 — What an action opens knows what it was opened for; a yes/no that starts from another record; a "not before" day gone by; time that goes on open tasks

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51982220225
Branch `packet/OPENED-FILLS-1` from `610cd3762` (packet/BATCH-274), with PROOF-3 `fed57069a` (accepted) merged, because the note asks that its company switches the cures on. PROOF-3 rows (5), (3), (4) and the yes/no fault. No migration, role, permission, account, tax rule or new change kind. No question for the owner.

## Reused
`opens` (GREEN-TAG-1); the starting value (LOOKUP-KEEP-1); the marks of the work plan (PLAN-DATES-1); `declareClockStages` (CLOCK-FIX-1).

## (5) Confirm of a booked unit may open a record
- **The first of the brief's two ways.** Agree cannot know the pump, because none is booked then; Confirm does. The check has the hire and the pump from its first moment: no empty link, nothing to fill, nothing typed that could be overwritten, nothing to take back.
- **Why not the fill:** no operation changes a link of a saved record (`module-runtime-interpreter.ts`, the writable set of an update), and nothing keeps who wrote one. It would need a new writer, a new store and a rule for each booking step.
- **Only Confirm, not Hold,** which lapses by itself. Only for one tracked unit whose role has a Return: that one's state read answers for the booking, so no SQL changes.
- **What it does not follow, read by the approver:** cancelled later, or exchanged before the hand-over, the record stays as it is, and the exchange opens none for the other unit. A check for the other unit there is filed: a second choice, on Exchange.
- **An older design is told:** a move that opens a type with a link to what is booked says that this link stays empty, and names Confirm.
- Refused and not offered: a Confirm that a booking set presses for its members; the set would open nothing.
- If the record cannot be opened whole, nothing is confirmed (the person's own rights). Operation reader 249 (240 in the lane).

## Yes/no
`startingKindOf` said `boolean`, the word the field form does not know; now `yesNo`. On the database: starts as the customer's, typed over it stays, emptied source gives none.

## (3) The plan
"Its “not before” day has passed and nothing has begun": no fixed date, not started, no time clocked, no clock running (`time_running_for_records`, one more read for each kind of work). Time on what belongs to the work (its lines with a clock, or the open tasks of (4)) counts too, stopped or running, also after the task was taken off. Where the reader may not see that time, nothing is said. Hours left are as before.

## (4) The clock of a record asks which open task
- One more `of` for `declareClockStages`: a type that has a clock of its own and one link to the record, as its lines or as records of their own. The owner ticks the stages in which one is open; nothing is guessed. While one is, Clock in on the record is refused by its writer, and its page names the open ones as links to their own clock. None ticked: the same bytes as before.
- Refused in Customize, in both orders: a stage at which no clock can start there; an action that also clocks in on the record; time that goes round in a circle. A line's record is never offered as its open work: that `of` keeps its older meaning.
- A clock that runs already goes on, and the same press sent twice gets its first answer. "Correct time" asks nothing.
- Said to the approver: the record's pay rates do not cost time on such a task, and what bills the record's time does not bill it; a work plan counts it as begun and takes no hours off.
- Read in the clock's own transaction; a task opened in that same moment is not waited for. Operation reader 250 (241 in the lane).

## Doors and functions changed
`confirmedUnitBooking`, `openingStep`, `openedRecordsProblem` (canonical); `openedRecordTargets`, `openedRecordSentence` (offer, form, approver, assistant); `bookingState`, `aheadOfOpening` (`opened-records.ts`); `planWork`, `planAroundDiary`; `clockWorkOwners`, `clockStagesProblem`, `applyClockStages`, `clockStageChangeSentences`; `TimeCapabilityExecutor.execute`; `readWorkPlan` with `begunBelow`; the record page (`clockOpenWork`).

## Review: ACCEPT at 6b744c6f0 (first read, 2c1002e7d: REVISE, two points, both cured)
1. The plan said "nothing has begun" while people worked on the job's tasks. Red on that code, green now: `work-plan`, "time on the steps of a job". 2. Where a job also links to one of its tasks, the older "only while its Job is open" was taken for the new choice. Red, green: `opened-fills`, "keeps the older choice" and "in a circle".

## Closed and the same for others
- Real sign-in: `addLinkedStep`, `declareClockStages`, `declareStartingValue` and `addWorkPlan` wait whole for their own review, so `staff_member_closed_part` needs no row.
- Company B: its release, offers, prompt, schemas and approver's text are the same bytes (`company-rule-pins.json`). `words` was taken again after comparing both texts: only the assistant's lines for the two kinds differ.

## Control
`of-confirmed-in-a-set-opens-nothing` (bookings): red and restored. The own rights are held by GREEN-TAG-1's. None for the plan, the yes/no and the clock: outside the five areas.

## Gates
Node 22.22.2, PostgreSQL 16 en_US.UTF-8 in the sandbox. On the last code, `6b744c6f0`:
- Types, production build, boundaries, `check:app-release`, ESLint and Prettier on the touched files, `regen-shared --check`, `pack --check` (shards 594 to 597), expected-red validate: green.
- PostgreSQL, 0 failed: `opened-fills` 7 (one by clicking in Chromium), `clock-open-work` 3, `work-plan` 19, `plan-dates` 6, `clock-stages` 7, `line-host` 12, `time-billing` 12, `proof3-long-run` 21 (1,099 s beside two other runs; its limit alone is 1,068, PROOF-3 measured 831 and 877), `proof3-cured` 4.
- Unit: the 31 nearest files, 0 failed, with `customization-upgrade` 140.
On `2c1002e7d` or before: PostgreSQL `returned-unit-check`, `-exchange`, `-exchange-over`, `proof-hire-stock` 21, `proof2-cured` 8, `proof2-make-plan` 10, `starting-values` 11, `time-clock` 30, `line-host-clicks`, `clock-fix-clicks`, `owner-clicks-unit-exchange`: 0 failed. 93 unit files: 0 failed.
- Compiler 247, integration 482, architecture 455 on `2c1002e7d`. Red there and cured since: the coverage decision for `openWork`, the database helper behind `proof3-refusals`. Red under load, green alone: the two compile budgets. Red on the base too: "the API entry point refuses the demo scanner with an external database URL", "the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease".
- **For the orchestrator, they need Docker:** "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "... does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition", "matrix lock and legacy-process waits fail busy at their bounded deadline".

## Not verified
Hosted CI; the whole unit matrix; the compiler, integration and architecture suites whole on the last tree; `check:language-coverage` and `check:reachability` (they need a full run's evidence); a real model call.

## Filed
- A person who may not see the open tasks reads the refusal without their names.
- A type with two links to the record is not offered for (4).
- From the review: tasks whose own clock depends on the stage of their job, with (4): outside that stage neither takes a clock, and both pages say so; a press sent again after its clock was stopped, with a task added meanwhile, gets the question; a check for the other unit at an exchange before the hand-over.
- The mark looks one level down: time on the lines of a job's tasks does not take the job's mark away.
- `proof3-refusals` reached the database helper through `proof-jobs` and `proof3-company`, so `test-lock-observability` was red with PROOF-3 merged; two imports changed here.

## Test it yourself
1. Customize, "Confirm Pump on Hires also opens Checks": choose both links, approve. Agree and hold a hire: no check. Press Confirm: the page says that a check is opened; it names the hire and the pump.
2. Customize, "What a field starts as": a yes/no of a hire from the yes/no of its customer.
3. Work plan: a job with a "not before" day last week, not started: the mark stands beside it; clock in on it, and it goes.
4. Customize, "Where a clock may start", "Jobs: time goes on its Job tasks while one is open", tick Open. A job with two open tasks shows both names instead of Clock in; finish both, and the job takes the clock again.
