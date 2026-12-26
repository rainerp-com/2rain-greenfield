# CLOCKS-1 — Two gaps between clocks: a sum that counts a running clock, a day that starts with the first job

Status: BUILDING
CI tier: pending full
Branch `packet/CLOCKS-1` from `packet/BATCH-276` 0b441ccf4. Critical: hours are billed and costed. Trades: a repair shop and a fabrication shop; no trade word in the code. No new role, permission, ledger role, account or tax rule. No question is open.

## What exists and is reused
- The clock (0133, 0303): one open day and one open job per person, one lock per person, corrections by named people, My time with "on no job". The owner's length after which a clock is too long (`flagOpenAfterHours`).
- Totals of clocked hours (0285), and beside them what still runs (`time_running_for_records`, 0312, `runningTime` on a record).
- One press that also makes a record, all or nothing, each part through its ordinary door with the person's own right (`writeTogether`, `openedRecordKey`, `partRefusal`).

## What is new
1. **A sum counts a running clock.** A record keeps its ended hours in `values` (2.25), so whatever bills, pays, books, prints or decides goes on reading 2.25. Beside them `runningTime` now carries the figure with the running clock (2.75), also for a figure worked out from it (planned less real). The pages, the lists and the assistant show that one, with "a clock is still running" and that it is not billed, paid or booked. The work plan takes running time off as well.
2. **One moment per page.** The first read of a page's snapshot fixes the instant, every later one uses it.
3. **A forgotten clock.** Past the owner's length a running clock is left out of the sum and the page asks whether it was forgotten.
4. **One change kind, `declareClockStart`** (closed in the real sign-in), with two offers:
   - on the day's record type: *the day starts with the first clock on a job*. The owner names the field that takes the person and the day, and what End the day does with a running job clock: end it, or ask first.
   - on a type with a clock that belongs to another record: *a person may name work that is not there yet*. The owner names the text field. The page of the record asks "What do you do?" and starts the clock on a line with that text, without a price.
5. **Corrected time.** With the day rule, a job's time that leaves its day moves the day's edge with it where both began or ended together, else it is refused with the day's times. A day cannot be cut shorter than the job time in it.

## Doors and functions that change
- Migration 0348: `time_apply`, `time_correct`, `time_my_open_entries` (last texts 0303), `time_running_for_records` (0312, more columns), new `time_read_at`, `time_day_wanted`.
- The operation gateway: Clock in on a job (then the day's record and its Clock in), Clock in with a named line (first the line). `ownClockOut` and End the day (then the job's clock too).
- `TimeClockOperationBinding`: `startsWithJob` and `jobAtEnd` on a day block, `named` on a job block. Operation reader 256.
- No table, no grant to anybody but the runtime login for the new read.

## Where it meets the neighbours
- SHOP-PLAN-2: only the hours taken off in `readWorkPlan` and their sentence. LINES-MOVE-1: a line with a running clock refuses there; nothing here moves a line.
