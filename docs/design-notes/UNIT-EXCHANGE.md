# Several booked units on one order, and exchanging one — design

Status: slices 1 and 2 of decision 2 are BUILT by UNIT-EXCHANGE-1 (`docs/execution/packets/UNIT-EXCHANGE-1.md`), as designed but for these: the exchange is a third choice of `addBookingSlotTasks`, not a new choices version, so a role that exists already takes it too; its right is given by name only; the other unit is posted first. Not built: decision 1 (several units on one order) and slice 3 (the same press also moves the unit that came back to a stage of its own). Critical: posting kernel, stock, money.

## What exists today (measured on PostgreSQL, `test/postgres/billing-exchange.test.ts`, 30.00 a day, seven days)
| How the change of unit is recorded | Billed | Right? |
|---|---|---|
| One booking, exchanged by the booking engine (`swap`) at noon of the fifth day | 210.00 | yes: seven days, one run of time |
| Two records, returned and handed over at one stated instant | 150.00 + 90.00 = 240.00 | no hour is on both, but a started day is a day, so the day of the change is charged twice |

- The engine's exchange (0059 `swap`) ends the first unit's use and starts the second's at one instant, inside one booking. Billing reads both legs as one engagement. **Nothing about billing has to change.**
- (Before UNIT-EXCHANGE-1.) No Customize form makes the step: `booking-slot.ts` mints hold, confirm, cancel, change dates, start and return only.
- (Before UNIT-EXCHANGE-1.) A unit that is also stock refuses it (`booking.stockLinkedRole`, 0221), because it would change who holds the unit without moving stock.
- One record has one hand-over per role where time is billed (`booking.possessionAlreadyRecorded`), so billing never guesses which rental a charge is for.

## Decision 1: several units = one record for each unit, linked to the order
An owner-built type "unit on an order", linked to the order, is already a booked record with its own booking, hand-over, return, stock and billed time. Every engine keeps its rule of one booking per record and role. A line of a line table is not made the owner of a booking: the hand-over Task, the rate plan and the invoice link all start from a record with its own page and customer, and giving a line those would copy them.
Missing for an owner, in this order:
1. a button on the order that makes one such record for each unit wanted, carrying customer, currency and dates (the existing raise-from-lines block, with the two dates added);
2. one invoice for all of them: a gather step over the linked records (today each record drafts its own invoice);
3. the order's page lists the units with their state, and the order cannot close while one is out (the existing "blocked by a linked record" question, BOOKING-EDGES-1).

## Decision 2: an exchange = the engine's own step, inside one booking
Never "return plus a new record" for a rental billed by the day. Slices:
1. **Exchange for a unit that is not stock.** `exchange` as a seventh verb of a tracked role in `declareBookingSlot` (a new choices version, so roles made before keep their bytes), its own permission, a Task that picks the replacement from the free units, and words. The assistant drafts the same bytes.
2. **Exchange for a unit that is stock.** One confirmation, one transaction, four movements: the first unit back to where it left from, the second from its place to its out place.
   - Today's pairing knows one `out` and one `back` for a booking. It must be keyed by the booking and its revision, because a unit can go out, be exchanged and come back on the same booking: `inventory_custody_terminal_source`, `booking_stock_paired`, `booking_stock_matches`, `inventory_custody_movements`, `inventory_document_matches`, and the "is it out" reads in 0224 and 0242.
   - The review names both units, the item and place of each, and the instant. Both rows are locked in the endpoints' order; both items in the stock order.
   - In a company with stock accounting each pair writes one neutral outcome. The two units may be different items: value stays with each item.
   - The replacement must be free from the exchange to the agreed end, and in stock at its place, or nothing happens.
3. **Broken-down first unit.** The same press may block the returned unit (the existing block on a bookable record). No new state.

## Harms to prove closed, each with a control
Both units billed for one hour (`bs1-exchange-billed-twice`, built); one stock pair without the other; the second unit taken from a booking of somebody else; the first unit still shown out; the same press twice moving stock twice; the unit returned to where the *second* left from.

## For the owner to choose (nothing is assumed)
1. A replacement at another price: (a) the order's price stays (today's rule: one price for the booking, recommended), or (b) the new unit's own price from the exchange on. (b) is a new pricing rule.
2. Time without a working unit between breakdown and replacement: (a) billed, (b) not billed by using the engine's pause until the exchange. Who may decide it is an access question.
3. Whether a started day is charged once for the order or once for each unit when units come and go separately. Today: once for each record.

## Join notes
RATE-CARD-1 (several rates in one plan) reads the same single run of time, so an exchange keeps the cheapest mix. BILLING-FOLLOWUPS-1 stores the days a line covers; one engagement means one set of days. BOOKED-STAGES-1 limits where a booking may be held, confirmed or moved; `exchange` must join that list. BOOKING-TIMES-1's stated time applies to the exchange as to a hand-over.
