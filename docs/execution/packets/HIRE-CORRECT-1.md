# HIRE-CORRECT-1 — change the dates; correct or take back a hand-over or a return

Status: IN PROGRESS (design, ready to read; building goes on)
CI tier: pending full
Branch `packet/HIRE-CORRECT-1` from `packet/BATCH-263` `088454c48`. Critical: bookings, stock, money. Released from the hold by the owner on 2026-12-23, for exactly this gap.
Trades that use it: equipment or vehicle hire, and rooms, desks or storage units booked for a time. No trade word is in the code.

## What stands today
- `changeInterval` ("Change hours for ...") is made for every role and offered on no page. The page even says "cancel the booking and hold again".
- `correctActuals` (0059, 0062) moves the start or end of a use. It takes back only a pause, and is refused for a role that moves stock. No design makes the operation.
- Each tracked role already has the right "Correct ... hand-overs and returns". Its approver's text says that nothing uses it until a correction task is added. This is that task.
- Billing keeps one running total, so a corrected time already comes on the next bill; when more was issued than is owed, Generate says that a credit is needed.
- Searched, nobody builds it: PAUSE-RENT-1 (pauses only), CREDIT-AHEAD-1 (the credit for time billed ahead), EARLY-OUT-1 and BOOKING-EDGES-1 (read the dates, move none).

## Slice 1: "Change dates" (no migration)
One choice on a booking role (`addBookingSlotTasks` with `dates`), beside the exchange. A role without it keeps its bytes. The button stands on the record that carries the booking.
1. The form opens with the dates the booking has now. Longer or shorter; after the hand-over only the end.
2. Before the yes: the old and the new dates; the other booking that stands in the way, by its record's name, and then no yes; the price for the old and for the new dates, by the engine that bills (`quoteBillingService`), never a second formula.
3. Where Hold takes its hours from two dates of the record (`periodFrom`), those two dates and the booking change in ONE transaction, by the record's own update action and the person's own right. A record its stage locks is refused, naming the action that opens it. Without `periodFrom` only the booking moves, and the page says so.
4. The database checks again under its locks. The same press twice is one change.

## Slice 2: "Correct the time" and "It never happened" (migration 0294)
A second choice (`corrections`): one operation, `correctActuals`, under the existing right, and two buttons.
- **The time.** Of the last hand-over or the last return, with a reason, inside the role's correction days.
- **It never happened.** Only the last event of a booking: a return first, then its hand-over. A return taken back: the unit is out again, in the same use. A hand-over taken back: the booking is confirmed again, its use is void, so there is no rent, and it can be handed over later.
- **Stock.** Nothing is erased. Each correction posts opposite transfers dated at the moment they correct, and for a new time the same transfer at the new moment, with the booking event in ONE transaction. They use the legs of 0254. A closed period, a time before the books start, or stock below zero refuses all of it, in words. The database refuses the booking half or the stock half alone.
- **Refused by name:** another booking that has the unit or had it then; a record the return opened that is still open; an exchange after the event; a second correction of the same revision.

## Money
Nothing issued is changed. The review shows what is billed and what will be owed, from `reviewChargeBinding`. More owed: the next bill has it. Less owed: Generate says what a credit has to be, as for every late correction today.

## Harms, each with a control
Dates moved over another booking; the record's dates and the booking apart; the price shown not the price billed; stock corrected without the booking, or the booking without stock; a take-back dated in a closed period; rent left on a hand-over that never was; the same press moving stock twice; another company's booking; an older program reading the choice (reader 205).

## Amounts by hand (30.00 a day)
| Case | Worked out | Amount |
|---|---|---|
| 7 days made 10 | 10 x 30 | 210.00 becomes 300.00 |
| 7 days made 5 | 5 x 30 | 210.00 becomes 150.00 |
| out Tue 09:00, really Mon 15:00, back Fri 15:00 | 4 days, was 3 d 6 h = 4 started | 120.00 both |
| out Tue 09:00, really Mon 08:00, back Fri 15:00 | 4 d 7 h = 5 started | 120.00 becomes 150.00 |
| hand-over taken back, nothing issued | no use | 0.00 |

## Reader, please look at
1. **The right.** I read "Correct ... hand-overs and returns" as made for this, so no right is made or widened; the unit's stock still needs its own right. Do you agree?
2. Writing the record's two dates with the booking, by the record's own update.
