# KIND-COUNT-1 — things booked by name and asked for by kind, in one count

Status: BUILDING
CI tier: pending full
Branch `packet/KIND-COUNT-1` from `packet/BATCH-276` cbb12a54e. Critical: bookings, stock, `db/migrations`. Trades: hire (small machines, numbered fence panels), repair (loan units, bays), making (jigs, trolleys). Slice 3 of SEVERAL-UNITS-1. No question to the owner: no role, account or tax rule, no permission beyond the one named below; the price is asked as for a named thing.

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

## The design read (REVISE at 216458081, seven points) and how each is built
- **B1** The count compares TOTALS before and after, never booking by booking. A pick never adds to what is short, so it passes unless the picked one itself is taken. Who is short is said in the order of asking.
- **B2** One sum. The page asks how many more the save would take (the same solver, the same totals); a conflict is said beside the number and never replaces it.
- **B3** No limit on how many are counted: things that are alike are counted as groups. Only the deep search, needed when things have different gaps, keeps its limit; an answer it cannot prove is refused also under "warn".
- **B4** One function gives the days on which a thing of a kind is taken: bookings by name, days off, times out of service, days before it arrives, a stage that passes and lateness each to the end of the business day (worked out anew at each read). Other stages that stop bookings have no end.
- **B5** A thing without its stock is not free: more things kept at a place than pieces that are neither gone nor reserved, or a number that lies nowhere. A slip, a write-off or a reservation that would make a kind shorter is refused under "stop"; under "warn" it is made and the short list says it. Lock rule of BOOKED-STOCK-1: "try again", never wait.
- **B6** The asking carries the role's stages, giving back, must-match and hours; one step after every change of a design copies them, and the compiler refuses a release in which they differ.
- **B7** "Change dates" as the role has it, and "Change how many". On a record without lines more than one is refused, in words.
- **The right.** One is written, "See ... availability" of the kinds, as every bookable type has. It is given by name only: no role has it until the company ticks it, and without it a person sees no number.
- **Not in it:** opening hours of a thing (`calendar`) are asked at the pick, not in the count. There are no buffers between bookings and no bookings without an end on this platform.

## Locks (for the design read)
- `chooseUnit`: diaries {kind, picked thing} by key; request key; module rows of the claim's record, the receiving line, kind and thing in ONE call of `booking_lock_kit_endpoints`; policy; permissions; approval; owner cursors by key; then claim down BEFORE the named row goes in, the count compared before and after. The same order as `assignUnit`.
- Taking a thing away by its stage takes no diary lock: it never refuses because of a claim, so either order of the two commits is a true one, and the later one is seen in the short list. A slip or reservation takes the kind's row FOR SHARE NOWAIT at its end, after the stock locks.
- Joining or leaving a kind stays a command under the kind's row (`addMember`, `removeMember`): a thing nobody added is not counted, so an omission never oversells.

## Doors and functions that change
Migration 0345: `booking_apply_class` (0131), `booking_class_check`, `booking_check_class_confirm` (0090), `booking_unit_occupancy` (0088), `staff_member_closed_part` and `staff_part_waits` (last texts), new `platform.booking_kind_short`. Compiler: `booking.ts`, `booking-binding-schema.ts`, `document-posting.ts`. Customize: `booking-slot.ts`, new `booking-slot-kind.ts`. Doors: `booking-capability-executor.ts`, `booking-task.ts`, the record page, the assistant (same gateway). An import makes no bookings by kind (refused, as today).
