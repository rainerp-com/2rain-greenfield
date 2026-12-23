# PAUSE-RENT-1 — time in which the booked one did not work is not charged

Status: IN PROGRESS (design, ready to read; building goes on)
CI tier: pending full
Branch `packet/PAUSE-RENT-1` from `packet/BATCH-263` `088454c48`. Critical: money, bookings. Released from the hold by the owner on 2026-12-23 for exactly this gap.

## What stands today (measured, and it corrects the brief)
- The brief says the billed figures always get `pauses: []`. That is so only where a rule bills the **agreed dates**, and in the invented example of a price table (`billing-quote.ts`, the two places). A rule that bills **hand-over to return** replaces that evidence with the booking's own facts, pauses included (`service-use.ts` `serviceUseCoverage`, `booking.ts` `bookingServiceUse`). Measured on PostgreSQL with the engine's own `pause` and `resume`: seven days out at 30.00, down from 09:00 on day 3 to 09:00 on day 5, one press of Generate drafts **150.00**, a second press nothing more.
- The booking engine has `pause`, `resume` and `correctActuals` since 0059: one open pause at a time, no two that overlap, always inside the time it was out, each correction a new revision. An exchange keeps the pause, a return closes it.
- **The real gap:** no product design makes these steps, so nobody can record a pause; nothing on the page, the review or the invoice says why the amount is lower; a pause cannot be entered once the unit is back; a pause cannot be entered with its end in one go.
- No other branch builds it. `UNIT-DOWN.md` blocks *booking* a unit in repair and moves no money. `UNIT-EXCHANGE.md`, owner's choice 2, left this open: "pausing it is done by hand".

## What is built
1. **One choice on a booking role** (`addBookingSlotTasks` with `downTime`), like the exchange beside it: never part of the role itself, so a design without it keeps its bytes and digest. Trades that use it: equipment hire (a machine that stopped) and vehicle or trailer leasing (off the road); serviced rooms or desks the same way. No trade is named in code.
2. **Three buttons on the record that booked it:** "down" (from, until if known, reason), "works again" (when), "take off down time" (the undo). From and until are optional: empty is now, and still down. Each is read back in words before the yes.
3. **The amounts stay the engine's.** No price code is added. Rules that bill the agreed dates never read a booking: the choice is refused on a record type with such a rule, naming the rule, and binding such a rule there is refused in turn. Silence would charge a time the page says is not charged.
4. **Words from the billed evidence itself**, never worked out twice: "2 days not charged: unit down" beside the amount on the review, in the charge so far, on the invoice line and on the page. Only pauses inside the time the line bills are named.
5. **After a bill** nothing issued changes. Time is one running total, so the next bill is smaller by the difference and its words name the time. When the hire is over and more was issued than is owed, Generate drafts nothing and says what a credit has to be, as for every late correction today.

## Second slice: the rent stops before the unit is back (after the first is pushed)
The same fact with the engine's other reason, `operatorRequested`: open from the moment the customer is done, closed by the Return. So the unit stays out, stays with the customer, cannot be booked or handed over, and nothing that waits for Return opens earlier. "Goes on using it" is "works again". A stop planned for a date is that fact with a later start; it may be moved or taken back until its time is on a bill. Words: "Rent stopped on 10 May; not back yet". **Reader:** under a rule that charges an early return to the agreed end, a stop would save nothing after the return; proposed: the review says so before the yes, and the stop does not change that rule.

## Whose right (the STOP list, looked at)
No right is made or widened. Hold, Hand over and Return run under the record's own edit right, by which a person already sets when time starts and ends, also late; "down" and "works again" use that same right. The undo uses the role's existing "Correct … hand-overs and returns", which each tracked role already has and whose approver's text says "Nothing uses it until a correction task is added". The approver reads who can press each button. **Reader: please say if you see this otherwise.** The other way, a right of its own given by name only as for the exchange, would be a new right and is the owner's to choose.

## Engine change (migration 0278)
`pause` takes an optional end and, with one, also works after the return. It is the same writer with the same checks (inside the time out, no overlap, no later than now, the role's days for late entry, a note for an earlier time). `booking_owner_live` tells the page the pauses of a booking, only when the role has this choice. No table, grant or role.

## Amounts by hand (30.00 a day; 100/400/1000 for day/week/28 days)
| Case | Worked out | Amount |
|---|---|---|
| 7 days, down 2 whole days | 5 x 30 | 150.00 |
| 7 days, down 6 hours of one day | 6 days 18 h is 7 started days | 210.00 |
| 7 days, down 12 h and 12 h on two days | 6 whole days | 180.00 |
| 14 days, down day 6 to day 9, billed weekly | 5 x 30, then 6 x 30 | 150.00 + 180.00 |
| whole hire down | nothing | 0.00 |
| down days 2 to 4 and 3 to 5 (the calculation alone; a booking refuses the overlap) | 4 days off 7 | 90.00 |
| week 1 issued at 210.00, then 2 days of it entered | 12 x 30 less 210 | 150.00 |

Month, 28 days, early 28 days, billing to date and a change of month follow in the tests, each with its own row.

## Harms, each with a control
A pause left out of a bill; the same day taken off twice; an issued invoice changed; a press repeated; a pause of another company or another booking read; the words naming time that was charged; a rule that cannot see pauses going live beside the choice.

## Owner may change (nothing assumed beyond the brief)
1. An exchange does not end an open pause: the page says it is still marked down until "works again" is pressed.
2. The meter: use counted by readings is not changed by this packet.
3. A right of its own for these buttons (above).
