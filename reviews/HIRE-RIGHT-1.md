Verdict: ACCEPT
a6844519cc9fd41b97cf3bca3b351e09bfc2256c

# HIRE-RIGHT-1, code review round 2

Read only: nothing was run. Read: a4de12d2d, e11adef51, 519c9bac4, a6844519c. Round 1 stands in round1.md on the laptop and in this branch's history.
The product code is accepted. One control must be put right before the join: it cannot go red.

## Correction of my own round 1: B1 was wrong for a typed date
I wrote that the edit of a date holds no row lock when no rule watches it. That is not so. The two dates of `periodFrom` are always date-and-time fields (`surface-composition.ts`, the `periodFrom` check), and for every such field with a value the writer calls `resolveDateTimeInput` (`module-runtime-interpreter.ts:2845`, body at 10429), which reads the row `FOR UPDATE` in the same transaction, before `prepareMutation`. I missed that call. Anna's 9 June against Ben's Hold was already safe at ff70f5d7a, both ways round.
What was open is narrower: a date that is CLEARED (null skips that call) on a record without a rule on it. The new lock closes that for the ordinary edit.

## Must be put right before the join (test and record, no product code)
**The control `hire-right-dates-under-the-row-lock` cannot go red.** With `givesABookingItsHours(...)` replaced by `false`, the edit of "Ends at" to a typed day still locks the row in `resolveDateTimeInput`, so the Hold waits and one of the two is refused: the test stays green. This follows from reading; the red run of the lane will show it.
- Cure: let the edit in "two people at once" clear a date, on a record type without a rule that reads the dates (the hires of the test have one, `proof-hire-stock.ts`, "ends_at", which locks as well when it is bound to the edit). Or keep the test and drop the control, saying why.
- The record ("B1: an edit read the bookings before it had the row") and the claim of the control should say "a cleared date".

## B1, every path
- Save by a person, the assistant or an automation: one writer, row lock first, bookings read after it.
- Hold, Hand over, Change, and the booking command of a linked step: `booking_apply` locks the record's row `FOR UPDATE`, then compares its revision.
- A move that asks for a date: locked by `resolveDateTimeInput`. Only a move that CLEARS a booked date without a rule is still unlocked, because the new condition asks for `updateRecordEffect`. Small: drop that half of the condition (`givesABookingItsHours` already looks at the patch).
- Deadlock: none new found. The edit takes its own row and no unit diary, and reads the bookings without a lock; the booking commands take diaries first, then rows, a line before its header.

## B2
Cured. `booking_may_go_out_late` decides the late hand-over, what the page offers, and what keeps the dates. By hand: hire and booking 1 to 4 June, "no show" on 5 June, end typed as 9 June: refused with the way out; hand-over for 1 June: accepted, and the dates still agree. Never went out: hold 6 to 7 June, put the dates to it, and the old booking is closed for good.
a4de12d2d alone freed the dates of every booking that was over and so opened B2 wider; e11adef51 takes that back. At a6844519c no gap of it is left.

## Small points
- An extra Hold on the record, even one that runs out after 15 minutes, closes the late hand-over of the older booking for good. That is needed for the dates; the page should say it before that Hold.
- The question no longer leaves out bookings by kind and groups. By kind, a late hand-over is always refused by the engine (`booking.classUnassigned`, `booking.invalidStart`), and groups are not handed over on the page (the record's own limit). Both still keep the dates and are told "record that with Hand over first". The other half of the sentence, hold again first, does work.
- Small points 1, 2 and 4 of round 1 are built. S29 is still not cured, as ruled.

## For the join (after BATCH-266, which has 0272 to 0278)
- `booking_apply` and `platform.booking_owner_live`: start from 0278 (PAUSE-RENT-1) and add the marked lines, the new `booking.closed` question before `booking_fulfil` included.
- `booking_linked_state`: start from 0277 (DELIVER-UNIT-1). **Both packets answer a key `lapsed` with another shape:** there one object or null, here a list. `#bookedUnit` here spreads it (`...(lapsed ?? [])`) and throws on an object; `withLapsedBooking` there reads a list as one booking without an id. Keep one: DELIVER-UNIT-1's object, filled only when `booking_may_go_out_late` says yes, and let `#bookedUnit` read that one object.
- DELIVER-UNIT-1 asks its own question there (latest not cancelled, by agreed start). Without the shared one a delivery job offers a hand-over that the engine then refuses as closed.
- `booking_guard_fixed_unit`, `booking_block_operand`, `booking_availability` are not changed in BATCH-266. `booking_fulfil` comes from 0278; its `start` from "no show" must survive.
- The migration becomes 0279 or later; controls that name 0272 follow. HIRE-CORRECT-1 later: booking first, then the record's dates.
