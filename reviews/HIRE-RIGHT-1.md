Verdict: ACCEPT
884eadef04922e34cb167b8c690c5cb47f2c8db6

# HIRE-RIGHT-1, code review round 3: the cured control and the merge of BATCH-266

Read only: nothing was run. Read: 99dc892ca, e7e18245e, the hand-made parts of 884eadef0, and the four functions against 0277 and 0278.
The branch has since taken BATCH-266 once more (2893fced0); 0279 is the same there. That second merge was not read, except its conflict in `surface-runtime.ts` (imports only).
The product code and the merge are accepted. One control has to go before the join.

## Must be put right (test and record, no product code)
**`hire-right-dates-under-the-row-lock` still cannot go red, and my last advice was incomplete.** Every record that belongs to a company is locked earlier still: before the body runs, `readRecordCompany` reads the row `FOR NO KEY UPDATE` on the write's own connection (`module-runtime-interpreter.ts:3779`), for any field, typed or cleared. The Loans of the new test belong to a company (`three-in-one-setup.ts:219`, `entityOwned`). With the new line replaced by `false`, the Hold still waits, one of the two is refused, and the test stays green.
- So B1 of round 1 was wrong for every company's record. The new line matters only for a record shared by all companies, on a cleared date, with no rule on it. A shared record cannot book a unit that belongs to a company (`booking_apply`, `endpointUnavailable`).
- Cure: drop the control and keep the test, which proves the right thing. Keep the line as a second lock. Correct "B1" in the record: company records were always locked. Do not build a shared fleet for this.

## The merge
- `booking_apply`: 0278 whole, plus the two marked places (one step behind the clock; `booking.closed` before `booking_fulfil`).
- `booking_owner_live`: 0278 whole, `lapsed` and `pauses` beside each other.
- `booking_linked_state`: 0277 whole; `lapsed` is ONE object or null, filled only when `booking_may_go_out_late` says yes. `#bookedUnit` reads that object and does not take it for a unit that is out.
- `booking_fulfil`: not restated, 0278's own text stands; the start from "no show" and the voided attendance are in it.
- Readers 195 and 215 and the exports of both sides stand. Each control's original text stands exactly once.

## The late delivery with a pause, by hand
Agreed day -6 to -2, delivered day -6 09:00, down day -5 to -4, back day -3 09:00, 90.00 a day: 3 days out, 1 down, 2 x 90.00 = 180.00. Right.
The test can fail: with the pause lost it reads 270.00, with the agreed end in place of the return 270.00 as well, and a second bill run would add an amount. It covers both the booking the clock has settled and the one it has not. Stock goes 2/1, then 3/0.
The control `hire-right-late-delivery` breaks the settled case: the job is refused. Its expected word "noBooking" has to be confirmed by the lane's red run.

## For the join into BATCH-268, beside HIRE-CORRECT-1
- By hand: `booking_apply`, `platform.booking_owner_live`, `booking_guard_fixed_unit`. HIRE-CORRECT-1 alone restates `booking_fulfil`; its text must start from 0278, and its start from "no show" must stay.
- Whichever runs last carries all three packets in these functions. HIRE-CORRECT-1 still has them as 0273 on the old base: it becomes 0280 and starts from 0279.
- `booking_guard_fixed_unit`: both conditions hold together. Skip the status check when the old state is `returned` (a return taken back) OR when a plan begins later and the status lets it.
- "Change dates": booking first, then the record's own edit in the same transaction; `bookedDateRefusal` reads the new hours there. Then put the button's name in the sentences of `booked-dates.ts` and of the form.
- A hand-over taken back after the hours are over becomes "confirmed", and the clock makes it "no show" again. It can then be handed over late again and keeps the dates. Test that once in the join.
- Controls that name 0279 for these three functions move to the last migration.
- S29 (closing the hire of a lost unit) stays not cured.
