# OPENED-FILLS-1 — What an action opens knows what it was opened for; a yes/no that starts from another record; a "not before" day gone by; time that goes on open tasks

Status: BUILDING
CI tier: pending full
Branch `packet/OPENED-FILLS-1` from `610cd3762` (packet/BATCH-274), with PROOF-3 `fed57069a` (accepted) merged, because the note asks that its company switches the cures on. PROOF-3 rows (5), (3), (4) and the yes/no fault. No migration, role, permission, account, tax rule or new change kind. No question for the owner.

## Reused
`opens` (GREEN-TAG-1); the starting value (LOOKUP-KEEP-1); the marks of the work plan (PLAN-DATES-1); `declareClockStages` (CLOCK-FIX-1).

## (5) Confirm of a booked unit may open a record
- **The first of the brief's two ways.** Agree cannot know the pump, because none is booked then; Confirm does. The check has the hire and the pump from its first moment: no empty link, nothing to fill, nothing typed that could be overwritten, nothing to take back.
- **Why not the fill:** no operation changes a link of a saved record (`module-runtime-interpreter.ts`, the writable set of an update), and nothing keeps who wrote one. It would need a new writer, a new store and a rule for each booking step.
- **Only Confirm, not Hold,** which lapses by itself. Only for one tracked unit whose role has a Return: that one's state read answers for the booking, so no SQL changes.
- **What it does not follow, read by the approver:** cancelled later, or exchanged before the hand-over, the record stays as it is, and the exchange opens none for the other unit. **For the review:** if a check for the other unit is wanted there too, it is a second choice, on Exchange.
- **An older design is told:** a move that opens a type with a link to what is booked says that this link stays empty, and names Confirm.
- Refused and not offered: a Confirm that a booking set presses for its members; the set would open nothing.
- If the record cannot be opened whole, nothing is confirmed (the person's own rights). Operation reader 240.

## Yes/no
`startingKindOf` said `boolean`, the word the field form does not know; now `yesNo`. On the database: starts as the customer's, typed over it stays, emptied source gives none.

## (3) The plan
"Its “not before” day has passed and nothing has begun": no fixed date, not started, no time clocked, no clock running (`time_running_for_records`, one more read for each kind of work). Not said where the reader may not see its time.

## (4) The clock of a record asks which open task
- One more `of` for `declareClockStages`: a type that has a clock of its own and one link to the record, as its lines or as records of their own. The owner ticks the stages in which one is open; nothing is guessed. While one is, Clock in on the record is refused by its writer, and its page names the open ones as links to their own clock. None ticked: the same bytes as before.
- Refused in Customize, in both orders: a stage at which no clock can start there; an action that also clocks in on the record.
- A clock that runs already goes on, and the same press sent twice gets its first answer. "Correct time" asks nothing.
- Said to the approver: the record's pay rates do not cost time on such a task, and what bills the record's time does not bill it.
- Read in the clock's own transaction; a task opened in that same moment is not waited for. Operation reader 241.

## Doors and functions changed
`confirmedUnitBooking`, `openingStep`, `openedRecordsProblem` (canonical); `openedRecordTargets`, `openedRecordSentence` (offer, form, approver, assistant); `bookingState`, `aheadOfOpening` (`opened-records.ts`); `planWork`, `planAroundDiary`; `clockWorkOwners`, `clockStagesProblem`, `applyClockStages`, `clockStageChangeSentences`; `TimeCapabilityExecutor.execute`; the record page (`clockOpenWork`).

## Closed and the same for others
- Real sign-in: `addLinkedStep`, `declareClockStages`, `declareStartingValue` and `addWorkPlan` wait whole for their own review, so `staff_member_closed_part` needs no row.
- Company B: its release, offers, prompt, schemas and approver's text are the same bytes (`company-rule-pins.json`). `words` was taken again after comparing both texts: only the assistant's lines for the two kinds differ.

## Control
`of-confirmed-in-a-set-opens-nothing` (bookings): red and restored. The own rights are held by GREEN-TAG-1's. None for the plan, the yes/no and the clock: outside the five areas.

## Gates
@@GATES@@

## Not verified
Hosted CI; the whole unit matrix on the last tree; `check:language-coverage` and `check:reachability` (they need a full run's evidence); a real model call.

## Filed
- A person who may not see the open tasks reads the refusal without their names.
- A type with two links to the record is not offered for (4).

## Test it yourself
1. Customize, "Confirm Pump on Hires also opens Checks": choose both links, approve. Agree and hold a hire: no check. Press Confirm: the page says that a check is opened; it names the hire and the pump.
2. Customize, "What a field starts as": a yes/no of a hire from the yes/no of its customer.
3. Work plan: a job with a "not before" day last week, not started: the mark stands beside it; clock in on it, and it goes.
4. Customize, "Where a clock may start", "Jobs: time goes on its Job tasks while one is open", tick Open. A job with two open tasks shows both names instead of Clock in; finish both, and the job takes the clock again.
