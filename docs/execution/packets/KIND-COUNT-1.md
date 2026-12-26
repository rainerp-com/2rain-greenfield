# KIND-COUNT-1 — things booked by name and asked for by kind, in one count

Status: BUILDING
CI tier: pending full
Branch `packet/KIND-COUNT-1` from `packet/BATCH-276` cbb12a54e. Critical: bookings, stock, `db/migrations`. Trades: hire (small machines, numbered fence panels), repair (loan units, bays), making (jigs, trolleys). Slice 3 of SEVERAL-UNITS-1. No question to the owner: no new permission, role, account or tax rule; the price is asked as for a named thing.

## What exists and is reused
- A **kind** is a class resource (G19, 0088): a record that has members. Asking by kind is a class booking with a whole number; the members' own bookings are in the same count. The one place that counts is `booking_solve_eligible`: members of the kind, less those in a stage that stops bookings or gone from stock (`booking_blocked_members`), less every named booking and use (one that is late stays taken), less what is asked for by kind. It looks at the whole period, so it never promises a thing that nobody could hand over.
- One lock: every booking of a member takes its kind's diary row too, in ascending key order; then endpoints, policy, owners by key. Hold, exchange, other hours and hand-over already ask the count before and after under it.
- Hand over, Return, exchange, stock, number and price of a NAMED booking stay as they are. "Must match" (`resourceEligibility`) says which shop's things count for a line.

## What is missing today
Units that are stock may not belong to a kind; a kind has no buttons; the one picked stays a hidden part of the claim, so neither stock nor price ever sees it; the count can only refuse; nobody is told which bookings are short after a loss.

## What is new
1. **One setting of a booking role** (`addBookingSlotTasks`, `byKind`): the record type of the kinds, "stop" or "warn", and optionally the date of the thing from which it counts (not arrived before). It writes the kind's operations and buttons with the rights the role and the kind record have. No new kind of change; without it a design keeps its bytes. New reader rung.
2. **Stock things may be members**, only of a kind that never hands over itself: the compiler refuses a hand-over or a hidden pick (`assignUnit`) on a kind whose members are stock.
3. **Choose** (`chooseUnit`): in one commit the claim goes down by one (at the last one it ends) and a booking BY NAME of the picked thing stands in the role, same hours, same state. From there Hand over moves stock and the price runs as for any named booking. A line keeps one named booking: the second thing of a claim goes onto another line of the same order (`intoRecordId`).
4. **Stop or warn**: said in the design, asked in `booking_class_check` alone, so every door follows it. The page says the number free before the yes either way.
5. **Short bookings**: one read works out, in the order in which they were asked for, which claims can no longer be served. It cancels nothing. The page of the booking names it, and one list shows all; a person who may not read a booking gets the number and no name.

## Locks (for the design read)
- `chooseUnit`: diaries {kind, picked thing} by key; request key; module rows of the claim's record, the receiving line, kind and thing in ONE call of `booking_lock_kit_endpoints`; policy; permissions; approval; owner cursors by key; then claim down BEFORE the named row goes in, the count compared before and after. The same order as `assignUnit`.
- Taking a thing away (stage, slip) takes no diary lock: it never refuses because of a claim, so either order of the two commits is a true one, and the later one is seen in the short list.
- Joining or leaving a kind stays a command under the kind's row (`addMember`, `removeMember`): a thing nobody added is not counted, so an omission never oversells.

## Doors and functions that change
Migration 0345: `booking_apply_class` (0131), `booking_class_check`, `booking_check_class_confirm` (0090), `booking_unit_occupancy` (0088), `staff_member_closed_part` and `staff_part_waits` (last texts), new `platform.booking_kind_short`. Compiler: `booking.ts`, `booking-binding-schema.ts`, `document-posting.ts`. Customize: `booking-slot.ts`, new `booking-slot-kind.ts`. Doors: `booking-capability-executor.ts`, `booking-task.ts`, the record page, the assistant (same gateway). An import makes no bookings by kind (refused, as today).
