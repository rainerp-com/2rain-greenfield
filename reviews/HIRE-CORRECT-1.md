Verdict: REVISE
7b2be35a4a08faac69e54accfc7330d992b86f6b
Design read: GO WITH CHANGES

By reading only, against origin/packet/BATCH-263 (088454c48); no code was reviewed for landing. The block is right: one operation (`correctActuals`), its existing right, no second formula, nothing issued changes. Slice 1 may go on at once with 8 to 10. Changes 1 to 7 are binding for slice 2, silent wrong money first.

## Slice 2
1. **Rent never billed after a take-back and a credit.** 7 days issued at 210.00, the hand-over is taken back, a person credits 210.00, the hire goes out later for 5 days: owed 150.00, but the issued 210.00 still counts (credits are not in the allocations) and the credit "settles" the difference, so nothing is drafted and nothing said. 150.00 is lost. The same after "back earlier", a credit, then "back later". The one answer to "does a credit count as billed" belongs to CREDIT-AHEAD-1. Until it is there: `creditedOnLines` is read at the correction and in Generate, and the page names the credit and the amount to bill by hand. Test: issue, take back, credit, hand over again, Generate.
2. **"0.00" is not what the engine says.** With the only use void, `serviceUseCoverage` throws "none has use": Generate refuses with "no hand-over is recorded for this record yet" and says nothing about the 210.00 that was issued. Make this case its own answer: "It was never handed over. 210.00 is billed: credit it." Nothing billed: "nothing to charge". Test both.
3. **A pause that the return closed.** Return closes an open pause at the same moment (`booking_close_evidence`). (a) Return taken back: that pause must open again, or a unit that is down is charged. (b) Return corrected from Friday to Monday: the pause still ends on Friday, and the days down until Monday are charged; corrected to Thursday the engine refuses with `inconsistentTimeline`. The pause's end moves with the return when both ended at the same revision. (c) A hand-over cannot be taken back over a pause (the engine refuses it): say it, or void the pause in the same press and show it. 30.00 a day, down after 7 days, return pressed after 9 and taken back, really back after 12: 7 x 30 = 210.00; with the pause left closed it is 300.00.
4. **Meter hours vanish in silence.** Readings carry their own moments. Hand-over moved to before the first reading, or the return to after the last: `periodUsage` answers "pending", there is no hours line, and Generate does not read `quote.pendingReadings`. In a rule with `meterReadings`: ask for the moment and value of the reading in the same press, or refuse in words. Never a bill without its hours.
5. **Stock needs its own leg for every correction.** The unique index of 0254 allows one `out` and one `back` for each booking and leg; a hand-over has no leg. As written, take back + hand over again, or return taken back + Return again, collides with that index. Give each correction, and the next ordinary hand-over or return after one, the booking's revision as leg, and restate every reader: `booking_stock_matches`, `booking_stock_open`, `booking_stock_booked`, `booking_stock_shown`, the unit number read (0259) and `inventory_custody_movements`. Also:
   a. `booking_stock_paired` returns at once when the unit was out and is out: that is the time correction. It must ask for BOTH movements, or "the half alone is refused" is not true.
   b. `booking_stock_matches` compares ONE moment with the booking event. A time correction has two (old and new): bind both in 0294, and prove a wrong one is refused.
   c. Below zero is asked at the corrected moment AND at every later one, for item and place, also when the unit was moved or sold since.
   d. The unit is out for an order's promise in between: the available count after each step is a test, not a claim.
6. **Handed over before the record begins.** `start` refuses a time outside the agreed hours; `correctActuals` does not. Then billing refuses (`possessionBeforeStart`): with nothing issued "change its start", with an issued invoice "void those charges". So row 4 of your table (Mon 08:00, 150.00) holds only if the record starts on Monday 08:00 or its rule charges from the hand-over. Name the record's start in the table; say the consequence before the yes; and refuse it when issued charges would have to be voided, unless the person has seen exactly that. After a hand-over the booking's start cannot move (0137), so the way out must be a real one: test it.
7. **What the time limit measures.** `correctActuals` measures `maxCorrectionAgeDays` (31) from the START of the use. A return pressed wrongly yesterday on a hire of 40 days can never be corrected. For a return measure from its end, old and new. PAUSE-RENT-1 has the same trouble with a long pause.

## The return check, the job, the stage
- A take-back is refused while the opened record is open. **Also refuse it when that record is finished** and has parts, charges or a decision on the unit; else the second Return opens a second check and the damage is billed twice. Name the record and the way out (cancel it); if its type has no way to cancel, say so. Count checks in the database: take back, return again: exactly one open one.
- A delivery job that pressed the hand-over (DELIVER-UNIT-1) stays "Delivered". Its page must say that the hand-over was taken back, and the next one is pressed on the booking.
- The record's own stage ("Out") does not go back by itself. Say so on the page. Hand over must work from there, or the page names the stage.
- Restore the hours. Return cut `occupied_interval` at its moment. Take the old end from `before_fact`, and check the whole time since against bookings held, confirmed, out and finished in it. Name the other one only to a person who may read it.
- Sets, pools with a part returned and classes: refused in the compiler, by name. `booking_apply` lets a set's member through today.

## Slice 1
8. **One pair of dates, several bookings.** Two roles, or a set, can take their hours from the same two dates (`periodFrom`). Moving one leaves the other apart, and a bill by the record's dates then disagrees with a booking. Move all that read these dates, or refuse and name them. A set (`groupOperationRequired`) is refused with a sentence.
9. **A stage limit covers "Change hours"** (0141). A design that books only at one stage refuses every change while the unit is out. Do not widen the limit: hide the button and name the stages. The record's own update must not get round it either.
10. **The price shown.** A rule billed by use cannot be quoted before the hand-over ("none has use"). Work it out as "out from the first to the last agreed moment", with the prices pinned for this record, its pauses and what is billed so far, and say "if it comes back on ...". Shorter under "charged to the agreed end" lowers what is owed: both amounts before the yes. Update and booking are one press: one key, both read again under the locks, the booking told the record's NEW revision; same press twice, and a reader who wins between review and yes.

## Holds as designed
- **Issued and drafts:** issued never moves; the use cursor makes an unissued draft stale and its Issue is refused. Keep a test with a draft, an issued and a part-paid invoice.
- **Right:** I agree, none is made or widened: `correctActuals` asks the operation's and the steward's permission, stock keeps its own, the record's dates the update's own. The approval text names the roles that hold it and says it now moves stock and rent. Change dates keeps the right it has.
- **Swap:** refusing before an exchange, allowing after it: right. The event is the last one of the booking, never of one unit.
- **Closed period, nothing erased, two at once (revision), another company (endpoints read again):** right. In a closed period the sentence says: correct the bill by hand.
- **Amounts:** all five rows are right as arithmetic (row 4 under change 6).
- **Bytes, rollback:** an app without the choice is the same if 0294 restates every function with its later additions (0254, 0259, 0263, 0268, 0269). Reader 205 refuses the older runtime. Test a rollback with a booking corrected and still out: Return must work there, or the rollback waits in words.

## Order on the same bookings
**DELIVER-UNIT-1, PAUSE-RENT-1, this one, CREDIT-AHEAD-1 last** (FEE-28-1 before them all).
- After DELIVER-UNIT-1: a late press records the moment of the yes; "Correct the time" is then its way out, and its sentence should name it. Both change `booking-capability-executor.ts`: use its one shared stock file.
- After PAUSE-RENT-1: both restate `booking_fulfil` and `booking_owner_live`. Yours takes in its pause (3) and its late pause.
- Before CREDIT-AHEAD-1: its rows "return corrected to day 12 / day 5" need this operation, and it owns change 1.
Slice 1 needs none of them and can join alone.

## Not verified
Nothing was run.
