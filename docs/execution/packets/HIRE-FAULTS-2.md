# HIRE-FAULTS-2 — a hand-over taken back goes out again after the agreed end; how a month is counted

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51870310147

## Question to the owner: what is one month, for a price per month for the time used?
Today it runs from the day the time begins to the same date of the next month, and a part of it costs its share. That is written in ADR-0083 ("How a line earns its amount", 2) and the program does exactly that; no rule is broken. But nobody asked you, and PROOF-2's S11 expects calendar months. Nothing is built; the preview now says how a month is counted. At 930.00 a month:

| Used | A: from its own day (today) | B: by the calendar |
|---|---|---|
| 11 June to 1 August | one month + 21/31 = **1,560.00** (June 620.00, July 940.00) | 20/30 + one month = **1,550.00** (620.00, 930.00) |
| 15 January to 15 February | one month = **930.00** (510.00, 420.00) | 17/31 + 14/28 = **975.00** (510.00, 465.00) |
| 15 February to 15 March | one month = **930.00** (465.00, 465.00) | 14/28 + 14/31 = **885.00** (465.00, 420.00) |

With A, a month of use is always 930.00, whatever day it starts. With B, a whole calendar month is always 930.00. B exists already as a monthly amount charged for the part used (S11 passes that way). Which of the two should a price per month for the time used be, or should each rule choose?

Why July is 940.00: 11 June to 11 July is one month (30 days, 930.00); June took 20 of those 30 days, 620.00. 11 July to 1 August is 21 days of a month of 31, 630.00. All of it is 1,560.00, less 620.00 billed. No hours and no 28 days are in it.

## What was wrong with the hand-over
"It never happened" confirms the booking again. The next hand-over of a unit that is stock is a way out of its own, numbered by the booking's revision (0293). Once the agreed hours are over, the clock first marks the booking, one revision on, and then it is handed over. Four faults, each red first:
1. The number was one too low, so the database found no stock for the event: `booking.stockTransferRequired`, the refusal of S23.
2. A page read before the clock marked it, pressed afterwards: refused.
3. Once the clock had marked it, `booking_owner_stock` left the booking out: refused as "handed over before" on a fresh page too.
4. Exchanged after the take-back: the other unit was refused as "handed over before".

## The cure
- `booking-capability-executor.ts`: `#bookedUnit` asks `withLapsedBooking`, as a job's step does, so the number is the one after the clock's step; a page one step behind is the same press. A unit that has moved nothing on this booking goes out on a number of its own (4).
- Migration 0304 (provisional) restates `booking_owner_stock` from its last text, 0293, with the marked booking. Read only, no new right, only where a role's release lets hand-overs be put right. It could not be avoided: without what stock already says, a real time before the one taken back would have the unit out twice.
- Doors: the button and its page before, during and after the clock's step; the API and the assistant use the same executor (not run by themselves); a job's Delivered.
- **One new refusal, `booking.outBeforeTakenBack`**, where a bare database error came until now, after the yes: a job's Delivered with a time before the one taken back of the same unit is refused before the yes and points to Hand over on the record itself, which takes that time. It stops nothing that went through. A unit that took the other's place goes out as before. Who may not see the bookings still meets the bare error.
- The words of `booking.stockTransferRequired` and `booking.handedOverBefore` now say what is possible.

## Stays as it is
"It never happened" on a unit that came by an exchange is refused, by name. So are a time outside the agreed hours, one later than the role's days, and one while another booking had the unit or kept it. No amount, right or role changes.

## Amounts tested (90.00 a day, 3 units; agreed day 1 to 4, written down on day 6)
| Really out | Stock | Rent, back on day 4 |
|---|---|---|
| day 1 | 3/0, 2/1, 3/0 | 270.00 |
| day 2 | 2/1 | 180.00 |
| day 3: taken back twice; or another unit after an exchange | 2/1 | 90.00 |
| day 1, after day 2 was taken back | 2/1, 3/0 | 270.00 |

## How a month is counted, in the preview
`MONTH_COUNT_WORDS` in `pricing-window-words.ts`, read by the form's preview and by the approver, once: a month runs from its own day to the same date of the next month, or to the last day of a shorter one, not by the calendar. For one stretch it adds that days not charged are not counted: from 11 June, stopped from 1 to 6 July, the month ends on 16 July (930.00; a day more at 50.00 is 980.00, tested). Where a price per month alone is charged by its share and billed by calendar month, the 620.00 and 940.00 above are the example. The engine bills every figure in the tests. `PRICE_LENGTH_WORDS` got the short month too.

## Review (ACCEPT at b0bc1da5c, six smaller points, all taken)
1 the step asks only the unit that leaves; 2 and 3 the month's words; 4 "Otherwise book it again; if its hours are not over, cancel this booking first"; 5 this record; 6 tests: the same press twice, also for the exchanged unit (one transfer), and a hire that was down before the take-back (270.00).

## Controls (`test/evidence/HIRE-FAULTS-2.expected-red.json`), 7
`hf2-numbered-after-the-clock`, `hf2-page-before-the-clock`, `hf2-marked-stock-said`, `hf2-other-unit-way-out` (red with the stock kernel's own conflict, as the review expected), `hf2-step-earlier-refused`, `hf2-not-without-the-choice`, `hf2-month-said`. Each run red and restored in the sandbox by the runner. The older controls on the changed files still name their text once.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
- PostgreSQL, final code: `hire-faults` 13/0. Before the last three-line change to how `movedAfter` releases its savepoint: `hire-corrections` 7/0, `-edges` 7/0, `-linked` 1/0, `-delivered` 1/0, `-rollback` 1/0, `hire-right` 8/0, `hire-right-delivery` 4/0, `hire-dates` 6/0, `unit-exchange` 20/0, `delivered-unit` 24/0, `unit-stock-custody` 17/0, `proof-hire-plans` 10/0.
- Clicked in Chromium: `owner-clicks-hire-late` 1/0 (the owner alone, handed over, taken back, hours over, recorded with its time, returned), `owner-clicks-calendar-month` 1/0.
- Unit: 91 files that read the changed words, 1177/0 before the review; 45 files after it, 643/1. The one, `steps-that-stay` (`MODULE_STARTING_VALUE_REFUSED`), fails the same way on the untouched base. Architecture: 390/6; the six want a real Docker or its lock and fail the same way on the base.
- Typecheck, eslint, prettier and `regen-shared --check`: green. Two new PostgreSQL files, shards 487 and 488 (provisional).
- Not run: full CI, the other `hire-corrections-*`, `pause-rent*` and `owner-clicks-*` files; the assistant and the API by themselves; the hours ending in the moment between the program's read and the write (by reading: refused whole, the next press works).

## For the join
- Migration 0304 is a number other lanes took too; the control `hf2-marked-stock-said` names the file. No other lane restates `booking_owner_stock`, says the review.
- `db/schema.snapshot.json` was already behind at the base (0297 to 0303). Only this packet's one function is changed in it, so `check:schema` stays red until the join regenerates it.
- PROOF-2 is not on this base. Its test "TODAY WRONG S23" (`proof2-hire-stock`, `neverLeftThenOver`) turns red with this cure: the press now succeeds and the count is 2/1. Its "TODAY WRONG S11" stays until the owner has answered.

## Test it yourself
1. Hire a pump that is stock from yesterday to today, hand it over, press "It never happened": stock is 3/0.
2. Wait until the hire's end has passed, press Hand over, type yesterday's time and a note, confirm: stock is 2/1 and the rent counts from the time you typed.
3. In Customize, add a price per month to a record that is booked and read the preview: it says from which day to which day a month runs.
