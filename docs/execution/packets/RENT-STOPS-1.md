# RENT-STOPS-1 — Four moments of a booking: out, stopped, collected, back

Status: BUILDING
CI tier: pending full
Branch `packet/RENT-STOPS-1` from `packet/BATCH-276` 0b441ccf4. Critical: money, bookings. No new role, permission, ledger role, account or tax rule. No question to the owner. Trades: hire of machines; a workshop that lends a replacement; tools sent out to a site.

## Looked first: what exists and is reused
- **Stopped is there already:** "Stop the charge" (PAUSE-RENT-1) writes a stretch of time of the reason `operatorRequested` on the booking's use, now or on a day to come; it ends at Return. Every price reads such stretches, so **no price code is added**. The unit stays booked and out.
- **Missing:** nothing says that it was fetched; a stop that has begun has no other time and no undo, only "Charge again"; the job follows a date of the record or the booking's end, never the stop; the unit's page says who has it, not where it is.
- Reused: the use and its revisions, `correctActuals` and its right "Correct ... hand-overs and returns", the days a role may be corrected, `recordFollowers`, the one sum of what is billed and owed.

## Design
1. **Collected is a third reason (`collected`) of the same stretch.** It opens when the thing is on the truck and ends at Return. So without a stop the charge ends when it was collected; without either, at Return; with both, at the earlier. No table, state or stock movement: the booking stays in use, so nobody else can have the unit.
2. **Order:** out ≤ stopped ≤ collected ≤ back, asked once in `booking_fulfil`, whichever is entered first. A stop planned for later than the collection is taken off by it, as Return does today. After the collection the charge does not start again and the unit is not exchanged: record its return, or take the collection back.
3. **Correct or take back** a stop or a collection: another time or "it never happened", with a reason, by `correctActuals` on a binding that says `records: moments`; it touches nothing else and moves no stock. Out and back keep their own correction (HIRE-CORRECT-1). Nothing issued changes: the next bill has the rest, or the credit is named.
4. **The job follows the stop.** A follow rule may name a role of the first record: `date.stopOf: <slot>`. Its day is the day of the stop, else that of the collection, else the record's own date the rule names (`date.from`, now optional), else none. It is read from the booking, never copied onto the record, so every way of stopping counts: at once, a day typed for later, the agreed end of the booking, a correction, the undo. Moved, called off and left alone as RECORD-FOLLOWS-1 does it. The doors of a booking that move no stock do it in the press; one that moves stock tells what is left, as every posting press.
5. **Where it is:** the unit's page and its list, the record and the calendar read one function: with the customer, on its way back, yard. The company may give the three its own names.
6. **A driver's job** may record the collection as a step of its own action, as it does Return today.
7. **Customize:** one choice on a tracked unit role, "It is collected before it is back" (`addBookingSlotTasks`, `moments`), with the three names. Without it a design keeps its bytes. In the assistant from the same catalog; closed in the real sign-in (`staff_member_closed_part`, both walls).

## Doors and functions that change
- Migration 0348: the check of the reasons on `booking_use_revisions`; `booking_fulfil`, `booking_linked_state`, `booking_live_answer`, `staff_member_closed_part`, `staff_part_waits` from their last texts (0347, 0343); new, read only: `booking_moment`, `booking_unit_place`. Operation reader 256.
- `booking-binding-schema`, `billing-pauses` (refused beside a rule on agreed dates, in advance, or to the agreed end, as the stop is), `service-evidence` and `pause-words` ("collected"), `record-follower` with its host and Customize form, `booking-dates`/gateway (which presses are looked at), `booking-pauses`, `booking-correction-review`, `who-has-read`, `calendar`.
- Locks: the order of ADR-0094 point 9 as "Change dates" takes it (keys, diary, company, series, rows).

## Meets
LOST-SAYS-1: a loss ends a collection as it ends a stop; it restates `booking_fulfil` or its lock lists too: keep both, marked. KIND-COUNT-1 counts what is free: a collected unit is not. STAGE-BILLS-1: none expected.

## For the design reader
A day typed into a plain date of the record stays that record's date: it moves the job where no stop is there, and does not end the rent. The stop is typed on "Stop the charge", so there is one truth and one right.
