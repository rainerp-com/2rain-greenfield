# CLOCKS-1 — Two gaps between clocks: a sum that counts a running clock, a day that starts with the first job

Status: BUILDING
CI tier: pending full
Branch `packet/CLOCKS-1` from `packet/BATCH-276` 0b441ccf4. Critical: hours are billed and costed. Trades: a repair shop (jobs and tasks) and a fabrication shop (works and steps); no trade word in the code. No new role, permission, ledger role, account or tax rule. No question is open.

## What a company can do now
1. **A sum of hours counts a running clock.** 2.25 are written, a clock runs for 30 minutes: the job, its sections, the figures worked out from them (planned less real), the lists, the work plan and the assistant say 2.75, "With a clock still running (0.50 so far). What is billed, paid or booked counts 2.25." The record itself keeps 2.25 in `values`; pages alone show `runningTime[...].with`. So nothing that bills, books, prints, exports or decides had to change.
2. **One moment per page.** The first read of a page's snapshot fixes the instant (`time_read_at`), every later read of it uses the same.
3. **A forgotten clock.** Past the owner's own length (time rules, 1 to 24 hours) a running clock is in no sum; the page asks whether it was forgotten and says who can put it right.
4. **"How a clock starts"** (`declareClockStart`, closed in the real sign-in, off until chosen, takes itself off without a trace), two choices:
   - **The day starts with the first clock on a job**, at the same second, on a new record named after the person and the day; also when an action clocks the person in. While a day runs, or once one was ended that day, none starts. End the day ends the job's clock too, or asks first, as the owner chose. Day 8.50, jobs 7.25, 1.25 between. A day left running past the length is asked about before the next clock on a job.
   - **Named work.** On a job's page a person types what they do; a task with that text is made and the clock runs on it. It has no price, so nothing charges it until somebody gives it one. A type whose price fills itself in from the job is refused.
5. **Corrected time** (people the owner named). Where the job's clock and the day began or ended together, both move, for whoever may correct both; any other job time outside the day, and a day cut under its jobs, is refused with the reason. Across midnight and on both nights the clocks change the shift stays one.

## Doors and functions
- Migration 0348: `time_apply` and `time_correct` from their last text 0303; `time_running_for_records` from 0312, with two more columns; new `time_read_at`, `time_day_operation`, `time_day_known`, `time_end_job`, `time_day_around`, `time_move_day` (internal) and `platform.time_day_wanted` (runtime login only; the person comes from the request).
- Gateway: `#invokeClockIn` and `#startDay` run each part through its own door with the person's right, in one commit. A refusal leaves nothing.
- `TimeClockOperationBinding`: `named`, `startsWithJob`, `jobAtEnd`. Operation reader 256.
- `/?timeClock=named` (own form, same origin only); End the day posts `jobToo` only after it was asked.

## Decisions
- Who may not add the day's record or start the day cannot clock in on a job either, and is told so: a job clocked without its day would be a silent gap. The approver reads it.
- A clock after the day was ended starts no second day; that time is on no day. Start the day by hand does.
- A removed job entry leaves the day as it is. A time that lies in no day, from before the choice or after an ended day, is corrected as before.
- A figure that counts entries keeps the number of ended ones.

## Where it meets the neighbours
- SHOP-PLAN-2: in `readWorkPlan` only the hours taken off, and their sentence. LINES-MOVE-1: a line with a running clock refuses there; nothing here moves a line. BATCH-277 also claims 0348 and reader 256.
