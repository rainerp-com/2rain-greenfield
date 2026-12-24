Verdict: ACCEPT
842043439929017d9d704032a3bf18c0b6f9d06d

# HIRE-CORRECT-1, code review round 5

Read: 4785d5d2c, and the hand-made parts of 3c71a4ce7 and 842043439. Read only: no test, no database and no build was run by me, so "goes red" below is what the control's text does, not a run I saw. Of 842043439 I read the database, product and helper parts; `ci.yml` and the long script line in `package.json` I did not check.

No blocker. Point 4 is met by the database only (F1): it needs a small change in the join.

## 1. The 784.00: cured, in merge 3c71a4ce7

- 4785d5d2c only adds controls. The cure is hand-made text inside 3c71a4ce7.
- `booking_owner_corrected` tells the change that took the last hand-over back (`again`). `creditsByLine` (billing-credited.ts) counts every issued credit on a line billed before it as not billed, under every rule and whoever gave it. Generate, the one sum and the review before the yes all use it (`notBilledAgain`).
- Test, hire-corrections-ahead.test.ts: 1,120.00 issued, taken back, credited by hand, out again for 10 days. It asks for "Total CAD 784.00", the lines 1,000.00, 120.00, 700.00 and 84.00, and then nothing more to charge and nothing by hand.
- Control `hc1-undone-credit-still-billed` takes exactly that condition out and names that test.
- Not billed twice: what the charge now bills (`next`) is taken off what a person is asked to bill. Held by hire-corrections-owed.test.ts for an ordinary rule (credited before or after the take-back: 150.00, once) and by the unit test over many orders, now also under a rule that gives time back.
- The sum is no longer switched off under a rule that gives time back: 336.00 credited by hand and owed again is said on the review, Generate and the page (test and control `hc1-sum-off-for-a-rule`).
- Also looked for: a second hand-over that ends before the point billed until. It is not lost: `reviewPeriodStart` goes back to the last closed period or the start, and all is rated from the start against what is left of the lines. No test holds this case.
- The other points of round 4 are done: a stop that comes back is in the price before the yes (300.00, test and control); the dates review keeps the sums of a second rule; "It never happened" no longer promises a draft by the record; a delivery after a take-back moves the unit on a way out of its own (test).

## 2. The hand-made parts

- billing-quote.ts: only the stop that comes back is new. The planned price goes through the same calculation that bills (`wholePrice` calls `quoteBillingCycle`), so pauses, calendar-month prices and percentages follow it.
- billing-generate.ts: the button's own credits count as before for rules that give time back; the credits of the new case are added to them. A credit by hand on any other line stays a person's matter.
- Stock: the correction uses the shared functions of DELIVER-UNIT-1; each further transfer keeps a receipt of its own; the refusals for a closed period and for a date too far back are kept.
- 842043439 changes only comments and the number in the migration, and no other product code.

## 3. Migration 0284

- `booking_apply`, `booking_fulfil` and `booking_owner_live` stand on the text of 0282, which is PAUSE-RENT-1 after the renumbering; every line taken out is replaced by a wider one of this packet. `booking_guard_fixed_unit` stands on 0131, its last text on this branch.
- HIRE-RIGHT-1 (the start from "no show") is NOT in this branch: it is 0286 in BATCH-268. So that part cannot be judged here; the notes for BATCH-268 say how to join it.
- Grants: nothing is granted. The new inner functions are revoked from PUBLIC.
- Controls: every original in the changed evidence files stands exactly once at this head, none names an old number, and none sits in a function that 0284 writes anew.

## 4. Findings

- F1 (join, must be done). The new choice "corrections" is not closed in the worker or in the form's own reading, only in the database. `staff-design-screen.ts:266` takes `designCorrections`; `booked-record-draft.ts:578` puts `addBookingSlotTasks` with `corrections` into the set; the worker takes the set as a ready form (`customization-service.ts:4802`, `matchesBookedRecord`) before it asks for closed parts. The database refuses it: `staff_form_set_member` (0277:131) knows only `exchange` and `stock`. No right is opened. But a signed-in owner whose design carries that choice gets the whole design refused at the end. Close it in the worker and leave the choice out of the signed-in form, and add a row for it to both lists of closed parts. As a change of its own the kind is closed everywhere already.
- F2 (small, follows from the ruling). A credit given out of goodwill before the take-back is billed again without a word. Example: 210.00 issued, 30.00 given as goodwill, taken back, out again for 7 days: the next charge drafts 30.00.
- F3 (small). `hc1-delivery-on-the-first-way-out` accepts any of eight words, "succeeded" and "refused" among them. Name the one it dies on.

## 5. For the join into BATCH-268, not yet in the notes

- J1, git does not show it. REPEAT-BILL-1: the first invoice of a day decides its quantity, also after it was voided (`billedQuantities`, billing-charge-set.ts:281 and 428; billing-generate.ts:1164 and 1657). Lines billed before `again` must be left out there. Example: 2 units, 7 days at 30.00, 420.00 issued, taken back and credited; quantity 1, out again for 5 days: 150.00 is owed, 300.00 would be drafted.
- J2, git does not show it. The one sum's cost (`billingPlannedPrice`, billing-quote.ts:606 to 629 here) must be given the same `billedQuantities` as Generate. Example: 2 units for 7 days issued (420.00), 1 unit from day 8, the return corrected from day 10 to day 9: Generate reckons 480.00, the sum 270.00, and the page would call 150.00 too much.
- J3. A test for each of J1 and J2.
- J4. "Prepare what is due" runs with nobody there: check that a hire with something for a person to do after a correction is not shown as settled, and that the words are kept for the page.
- J5. 0284 is taken there (0284 to 0286); this one becomes 0287 or later. The controls of this packet and those of PAUSE-RENT-1 that name 0284 move with it.
- J6. F1.
