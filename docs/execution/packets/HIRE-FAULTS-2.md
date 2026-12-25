# HIRE-FAULTS-2 — a hand-over taken back goes out again after the agreed end; how a month is counted

Status: BUILDING (design)
CI tier: pending full

## Question to the owner: what is one month, for a price per month for the time used?
Today it runs from the day the time begins to the same date of the next month, and a part of it costs its share. That is written in ADR-0083 ("How a line earns its amount", 2) and it is what the program does. PROOF-2's S11 expects calendar months. Nothing is built; the preview now says how a month is counted. 930.00 a month:

| Used | A: from its own day (today) | B: by the calendar |
|---|---|---|
| 11 June to 1 August | 930.00 + 21/31 = **1,560.00** (June 620.00, July 940.00) | 20/30 + 930.00 = **1,550.00** (620.00, 930.00) |
| 15 January to 15 February | one month = **930.00** | 17/31 + 14/28 = 510.00 + 465.00 = **975.00** |
| 15 February to 15 March | one month = **930.00** | 14/28 + 14/31 = 465.00 + 420.00 = **885.00** |

B can be had today as a monthly amount that is charged for the part used (S11 passes that way: 620.00, 930.00).

## Design
**(a) What exists.** `correctActuals` with `takeBack` voids the use and confirms the booking again (0293). A second hand-over of a unit that is stock is a way out of its own, numbered by the booking's revision after it (`booking_stock_matches`, 0293; `#stockOf` in `booking-capability-executor.ts`, `revision + 1`).
**What is wrong.** Once the agreed hours are over, the engine first marks the booking "no show" (`booking_expire`), one revision on, and then hands over. The number the program gave is one too low, so the check at commit finds no transfer for the event and refuses with `booking.stockTransferRequired`. A page read before the clock marked it and pressed afterwards ends the same way.
**The cure, no migration.** The hand-over is numbered from the revision the clock's own step leaves: the live booking plus one when its hours are over, or the marked booking as it stands. A press that names the revision just before that step is taken as the same press, as the engine does since HIRE-RIGHT-1. `withLapsedBooking` already says this for a job's step; the button asks the same function.
**Doors.** The button on the record, its page before and after the sweep, the API and assistant (one executor), a job's "delivered" (right today; tested).
**After an exchange.** "It never happened" is refused once the unit came by an exchange, so there is nothing to record again. An exchange made after the take-back, before the unit leaves, then a late hand-over: the other unit goes out.
**Refusals that stay.** A time outside the agreed hours; later than the role's days; another customer had the unit since; not confirmed any more.

**Worked amounts (90.00 a day, 3 units).** Agreed day 1 to 4, taken back 3/0, handed over on day 6 with "day 1": 2/1; back day 4: 3/0 and 3 x 90 = 270.00. With "day 2": 2 x 90 = 180.00.

**(b)** The preview and the approver's text say, for each rule with a price per month, that a month runs from its own day and not by the calendar, with the example above where a part is charged by its share.
**Stays:** every amount, every migration, every right, the first hand-over after the end (HIRE-RIGHT-1).
