# OPENED-FILLS-1 — What an action opens knows what it was opened for; a yes/no that starts from another record; a "not before" day gone by; time that goes on tasks

Status: BUILDING
CI tier: pending full
Branch `packet/OPENED-FILLS-1` from `610cd3762` (packet/BATCH-274). PROOF-3 rows (5), (3), (4) and the yes/no fault. No migration, role, permission, account, tax rule or new change kind. No question for the owner.

## What exists already and is reused
- (5) `opens` (GREEN-TAG-1): a confirmed step opens one record, linked to its own record and to what the booking holds. Today only a move, a Return and an Exchange may do so.
- Yes/no: the starting value copies it already; only what the two evidence fields are made of is missing.
- (3) The marks of the work plan ("Its fixed date has passed").
- (4) `declareClockStages` (CLOCK-FIX-1): where a clock may start, by stages the owner ticks.

## (5) New: Confirm of a booked unit may open a record
- **Chosen: the first of the brief's two ways.** Agree cannot know the pump, because none is booked then; Confirm does. The check opened by Confirm has the hire and the pump from its first moment: no empty link, nothing to fill, nothing typed that could be overwritten, nothing to take back.
- **Why not the fill.** A link of a saved record can be changed by no operation today, and nothing keeps who wrote it. The fill would need a new writer, a new store and a rule for each booking step.
- **Only Confirm, not Hold:** a hold lapses by itself. Only a role for one tracked unit that also has a Return, whose state read answers for the booking.
- **What stays as it is, said to the approver:** the record opened keeps naming the unit confirmed then. Cancelled or exchanged before the hand-over, it stays, and the exchange opens none for the other one. A move that opens a type with a link to what is booked says that this link stays empty, and names Confirm.
- Changes: `openingStep`, `openedRecordProblem`, the words of the offer, form, page and approver; `bookingState` in `opened-records.ts` (asks by the Return, as an exchange does). An operation reader of its own.

## Yes/no
`startingKindOf` says `yesNo` for a yes/no, the kind the field form knows.

## (3) New mark
Work with a "not before" day before today and no fixed date, that has not started and has no time clocked: "Its “not before” day has passed and nothing has begun". Not said where a clock runs on it, or the reader may not see its time. Changes: `planWork`, `planAroundDiary`, `work-plan.ts`.

## (4) New: the clock on a record asks which of its open lines
- One more `of` for `declareClockStages`: a line table of the record whose lines have a clock of their own. The stages ticked there are the open ones, so nothing is guessed. While a line stands in one, Clock in on the record is refused, and its page names the open lines as links to their own Clock in. No stage ticked: as before, to the byte.
- Refused in Customize: a stage at which no clock can start on that line; a step that clocks in on that record.
- Said to the approver: time on a line has no pay rate and is not billed.
- Changes: the Clock in binding (`openLines`), its check in the compiler, the clock's executor, the record page, the words. An operation reader of its own.

## Order
Yes/no, (3), (5), (4); each its own commit with its test.
