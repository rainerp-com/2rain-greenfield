# EXCHANGE-ASKS-1 — An exchange that asks what the company wants to know

Status: BUILDING
CI tier: pending full
Branch `packet/EXCHANGE-ASKS-1` from 610cd3762 (BATCH-274), with RECORD-FOLLOWS-2 eade228d1 merged in. Critical by content: bookings, stock, records. PROOF-3 rows (7), (8), (6). No new permission, role, account or tax rule. Migration 0328 (provisional). No question to the owner.

## What exists and is reused
- "Can be exchanged" is a setting of a booking role (`addBookingSlotTasks`, `exchange`); its step is `swap`, which every door makes through `BookingCapabilityExecutor`. The command has a `reason` already, optional, kept with the use it opens (`booking_use_revisions.reason`).
- An exchange can open ONE record (GREEN-TAG-1 `opens`), in one commit: companies use it for the check of the one that comes back.
- RECORD-FOLLOWS-2: a record with a day has a delivery and a collection job in one list, one each, moved and called off with it. An exchange as a record of its own stands in its tests, but a person has to type it.
- The review of a hand-over has a place for one sentence that stops nothing (`handOverCaution`); the signatures of a record have a reader (`DocumentGateway.signatures`).

## What is new
All on the same choice, no new kind of change; each off by default, and without them a design keeps its bytes:
1. **Only of the same kind.** The company names a link of the booked type. The step compares it on the two, in the database (`booking_fulfil`, the one place every door passes) and under the locks that hold both; another one, or one that is empty on either, is refused in words that name both.
2. **A reason must be typed.** The step refuses without one. It stands in the history and on the page of the record that booked, with which one took the place of which and when, before the hand-over too.
3. **The exchange is written down.** The company names a type of its own, its link to the record that booked, and what is filled: the one that comes back, the one that goes out, the day, the reason, copies. It is opened in the commit of the exchange, beside a check. Its two jobs are RECORD-FOLLOWS-2 as it is: two buttons and two rules on that type.
4. **The undo.** The company may name the action that calls that record off. When an exchange brings back into use the very one the last exchange took away, and that record is in a stage from which the action leads, the action is made and no second record is written: its jobs are called off by their rules, a started one stays and is named. In any other stage the exchange was carried out, so it is a new one with a pair of its own.
5. **Hand over** (the record's own button, and a step of another record that does it): one sentence for each signature place without a standing signature. It refuses nothing.

## Doors and functions that change
`booking-slot-exchange.ts` (choice, sentence, form, assistant), `booking-binding-schema.ts` and the compiler's check of it, `BookingCapabilityExecutor` (a review of an exchange that moves stock runs in a trial, as a list's does since 0281, and leaves no approval), the gateway's opening of records and the followers' reach (3, 4), the exchange's review page and the signature sentence (`surface-composition.ts`, `booking-task.ts`, linked-step review).
Migration 0328, five functions from their last text: `booking_fulfil` asks 1 and 2, `booking_owner_live` tells the reasons, `booking_linked_state` by which request each exchange was made (so its record is found by that alone), `staff_member_closed_part` and `staff_part_waits` keep the new part (`asks`) closed. Four new internal functions, called by these only; no grant. Operation reader 241.

## Told apart
What the record of the exchange means is only what the company names here: never its stages or its place. A record of that type typed by hand is never taken for the one an exchange wrote.
