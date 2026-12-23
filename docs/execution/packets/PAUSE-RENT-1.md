# PAUSE-RENT-1 — time a unit was down, or was no longer wanted, is not charged

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/PAUSE-RENT-1` from `packet/BATCH-263` 088454c48, with `packet/FEE-28-1` f9c42edcf merged. Code final: 3392f6692. Critical: money, bookings. Released from the hold by the owner on 2026-12-23 for exactly this gap.
Used by at least two trades: equipment hire (a machine that stopped, one that is fetched later) and vehicle or trailer leasing (off the road, handed in at a yard); serviced rooms the same way. No trade word is in the code.

## The cause, measured before any code
A rule that bills hand-over to return already left out the pauses of a booking: 7 days at 30.00 with 2 down gave 150.00 through the engine's own `pause`. Nobody could record one, nothing said why the amount was lower, and it could not be entered after the return or with its end. Only rules on the agreed dates get `pauses: []`, by design. So **no price code was added**; the review gained the search for the bill that gives late down time back.

## What is built
1. **Down time**, a choice on a booking role (`addBookingSlotTasks`, `downTime`): "is down" (since, until if known, why), "works again", "take off down time".
2. **The charge stops before the return** (`chargeStop`), a choice of its own: "Stop the charge" now or on a day to come, "Charge … again". The unit stays out, booked and with the customer until Return; what waits for Return waits.
3. The page, the review, the charge so far and the invoice line say "2 days not charged: unit down (…)" or "charge stopped (…)", from the facts the bill was worked out on.
4. **After a bill** nothing issued changes. While the hire goes on the next bills are smaller and nobody is asked to credit; when it is over the exact credit is named. A credit beside down time that is taken off again is named with the amount to bill by hand.
5. The exchange offers "works again" for the unit that leaves; Return's review says how many days are not charged. Return takes off a planned stop that has not begun.
6. Both are in Customize and in the assistant's draft, from one catalog; the approver reads the form's own sentence.

## Refused, in words
- Either choice beside a rule on the agreed dates or in advance: such a rule never reads the use, so the page would say "not charged" for charged time.
- A stop beside a rule that charges to the agreed end or a minimum term.
- Generate, where hours are read from a meter and a reading is missing at the start or end of a pause.
- Down time that meets other down time; a stop taken back inside time an issued invoice settled.

## Rights
None made or widened (the reader agreed). Entries run under the role's Hand over. An entry later than a hand-over may be entered, and the undo, need the role's existing correction right; its approver now reads that it changes what is charged. The undo counts its 31 days from when the down time began, and the page says so.

## Amounts by hand (30.00 a day unless said)
| Case | Worked out | Amount |
|---|---|---|
| 7 days, 2 down / 6 hours down / twice 12 h down | 5 / 7 started / 6 days | 150 / 210 / 180 |
| 14 days weekly, days 5 to 8 down | 5, then 11 less 5 | 150, 180 |
| 37 days monthly, days 26 to 34 down | 26, then 29 less 26 | 780, 90 |
| 56 days every 28, days 26 to 30 down | 26, then 52 less 26 | 780, 780 |
| two that overlap (1 to 3, 2 to 5) / the whole hire | 3 / 0 days | 90 / nothing |
| 100/400 a day/week, 9 days, 2 down | 1 week | 400 |
| 28-day price early, 2 down | reached two days later | 1,000 |
| week 1 issued at 210, then 2 days entered; goes on / over | 12 x 30 less 210 / 5 x 30 less 210 | 150 / credit 60 |
| with 12 % and 2 %, 28 days early, 2 down | the 16th charged day | 1,000 + 120 + 20, once |
| the same, entered after the bill, over on day 19 | 14 charged days | credit 228 |
| stopped day 10, back day 13 / planned day 11, back day 20 | 10 / 11 days | 300 / 330 |
| planned day 12, back day 9 / used on again after 2 days | 9 / 8 days | 270 / 240 |
| clicked: 12 days, 2 down, 3 stopped | 7 days | 210 |

GATES_HERE

## For the join
- Migration 0272 is the next free number here (the brief said 0278): renumber it with the 18 older controls that name it. It restates `booking_fulfil` (0088), `booking_apply` and `booking_owner_live` (0254) whole, and swaps one check constraint so that only a stop may start later than it is recorded.
- Reader rung 195. `test/unit/line-host.test.ts` lists it. Then CREDIT-AHEAD-1.

## Not built, and what the owner may change
- The signed-in design page (Builder) has no box for either choice yet; Customize and the assistant have.
- Fixed recurring fees are not lowered by down time. A stop that began and was ended at a wrong time has no undo button.
- "Bill 60.00 by hand" stays on the page after it was billed: no bill counts a credit or a line by hand.
- An exchange does not end down time unless "works again" is ticked. Late entry reaches 31 days.

## Test it yourself
1. Customize, "Down time of …" and "Stop the charge before the return: …" on a record that books something handed over and returned: Review, Approve, Activate now.
2. Book and hand over a unit. Press "… is down", give an earlier time and a reason, and read the sentence before the yes. The page says how long is not charged.
3. "… works again". Then "Stop the charge for …" with a day next week: the page says it stops as planned. "Charge … again" takes it back.
4. Stop it now, return the unit later, press Generate charges: the days between are left out, and the invoice line says why.
