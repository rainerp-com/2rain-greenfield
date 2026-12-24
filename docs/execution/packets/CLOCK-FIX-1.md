# CLOCK-FIX-1 — correct clocked time, and where a clock may start

Status: STOP (slice 1 needs a right that does not exist: who may correct another person's time; slices 2 and 3 go on)
Branch `packet/CLOCK-FIX-1` from `origin/main` `28e63b0b0`. Critical: hours are billed and costed. Released from the hold by the owner on 2026-12-23, for exactly this gap.
Trades that use it: repair shops, fabrication, service calls, deliveries. No trade word is in the code.

## THE QUESTION FOR THE OWNER (slice 1)
**Who may correct, add or remove a time entry?** Looked for: every right a record type with time entries has.

| Right that exists | Why it does not fit |
|---|---|
| Clock in on Jobs | every technician has it: each could rewrite anybody's hours, which are billed and costed |
| See Job time | it only reads |
| Edit, archive, restore Jobs | given for the job's own fields; whoever has it today would silently also get the hours |
| Add a pay rate (by name only) | it is about pay, and needs pay rates to exist |

- The design (TIME-CLOCK.md §5.1) names a separate right, "Correct ... time", and the stored change keeps an empty place for it (`permissions.correct: null`). It was never made. The brief says not to invent it, so nothing of slice 1 is built.
- **A (recommended).** One new right per record type, "Correct Job time". It comes only when the owner adds "Correct time" to that record type; the approver reads it by name. To decide with it: do roles with every right get it by themselves (as every right added in Customize does today), or only people given it by name (as pay rates)? By name is the safer one.
- **B.** Use "Clock in on Jobs". Nothing new, but every technician can change every colleague's hours.
- **C.** A, and also: a person may set the end of their OWN forgotten clock, with a reason, under "Clock in".

## Slice 1, ready to build when answered
One operation in `time_apply` (correct, add, remove), with a reason. Each is a new revision; no row is changed or erased, and the note is carried forward. Times are marked as stated by a person, never in the future, never over another entry of the same person. A person's lock and the entry's revision: two people at once, one wins and the other reads who changed it.
- **Cost and hours** read the current revision, so they follow by themselves; a removed entry counts nowhere.
- **Draft bill:** its lines keep their entries (`sources`). Issue compares them under the lock and refuses with "out of date"; the next press makes the line again.
- **Issued invoice:** not touched. The difference is offered once, as a draft credit or on the next bill.
- **By hand, at 64.00 an hour:** 2:00 is 128.00; corrected to 1:30 it is 96.00; issued at 128.00, the credit offered is 32.00, once.

## Slice 2: at which stages a clock may start
- Today a clock starts at every stage, also on a closed or cancelled job. Only an archived record refuses. FACTS-1 only marks a clock left running on such a record.
- New change kind `limitClockStages` for a record type with time entries: the owner ticks stages. For a clock on lines, the stages are those of their record. Stages from which nothing goes on, and stages reached only by a cancelling move, are not offered. Taken off again, every stage is allowed as before.
- Stored as `stages` in the binding of Clock in alone, so an app without it keeps its bytes. Reader 209: an older program refuses the release instead of ignoring the rule.
- `time_apply` (migration 0296) checks it on the record it has locked, after the receipt: a stale page, the assistant and a direct call are refused too, and a repeated press still gets its first answer. The page says why instead of offering the button.
- **Clock out never asks**, wherever the record is.

## Slice 3: a day clock beside the job clock
- The day is a time block like any other, on a record type the owner chooses ("Work day"), marked `day`. It uses the two rights every time block already makes; no new kind of right.
- One person: one open day and one open job at most. Two days or two jobs at once stay refused. Only entries of the same sort meet.
- The day never counts as a job's hours: it cannot be billed as time, carry pay rates or give hours to another record. My time shows, for each day: the day, the time on jobs inside it, and the time on no job.
- **By hand:** day 08:00 to 16:30 is 8:30; jobs 08:15 to 10:15 and 11:00 to 14:30 are 5:30; on no job 3:00.

## Harms, each with a control
A clock started at a stage that is not allowed; a clock-out refused; a stage read before the lock; an older program that drops the rule; two jobs at once let through by the day; the day in a job's hours, cost or bill; the day of another person or company on the page; the same press twice.
