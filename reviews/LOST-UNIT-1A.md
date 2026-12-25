Verdict: REVISE
20cbac50ef7cec67235e80a488914c2a696c9f2f

# Round 2 (this SHA)

Read only; nothing was run. Diff read: 280d8d92e to 20cbac50ef. One later commit, 0f3ab52434, is on the branch;
it was not judged. Rates used below: 100.00 a day, 500.00 a week; replacement price 2,000.00.

## The points of round 1

- M1 done. 0294:153 no longer drops booking_stock_paired; the trigger and its constraint are in the snapshot again, with the
  WHEN of 0293. The function skips only the two events of a report (loss_event), and loss_report_complete checks those.
- M2 done for the invoice of the press, wrong in what the page says (M5) and in one case of a late hand-over (M6).
  Minimum one week, out 1 December 09:00, lost 2 December: pressed 20 or 4 December, 200.00 both times, and
  "it would add 300.00, not charged". Undo: the minimum counts again (the flag goes with the report).
- M3 done. The report's id is in the draft's fence (sameFence). Agreed 1 to 11 December, draft 800.00, lost 3 December: the old
  line is withdrawn, 300.00 drafted and issued. After the undo the fence is without it, so 800.00 again; a second report has another
  id, so 300.00 again. loss-report-dates tests the first two.
- M4 done by settled answer 21. Out 8 December 09:00, lost 10 December: pressed that day 08:00 it is 200.00 and the page says
  "until 08:00, as with a Return pressed now"; pressed on the 11th it is 300.00, "until the end of 10 December". The minute is
  not in the compared figures, the amounts are.
- O1, O2, O3, O4 done. O2: the reads of a costed take are asked first and by the same list for the names. O3: the four
  controls find their text once and still remove the same protection. O4: one read for a page.
- O5 done as far as it can be: 21 controls, and a test that the real sign-in is not given the press. The refusal of an unknown cost
  in a company with stock in its books stays untested; the record says why.

## Blocking, MONEY OR STOCK

M5. The page says a minimum "is not charged" when an issued invoice already charged it, and names no invoice.
Came with the repair (before it the minimum stayed owed, so nothing was too much).
loss-report.ts:1318 and :1382: chargeNow gets the words "too much", but they are shown only if `past.length`, and `past` holds only
lines whose period ENDS after the loss. A minimum charge is billed whole on the first periodic invoice (quote.ts, the
enrollment floor), whose period can end before the loss. chargedComponents then takes that minimum away.
sayMinimumLeft (billing-quote.ts:1221) compares two prices and never looks at what is billed.
Example: billed every seven days in arrears, minimum duration 14 days (1,000.00). Out 1 December 09:00. The invoice for 1 to 8 December is
issued: 1,000.00. Lost 9 December, pressed 12 December. Owed until the loss: 9 days, 700.00. Billed: 1,000.00, so 300.00 too much.
The page shows no "Rent already billed" part, and says: "The price has a minimum that was not reached: it would add CAD 300.00.
Rent stops on the loss date, so that is not charged." The person says yes and believes nothing has to be credited.
Settled answer 22 wants it named with number and amount before the yes. The record's own charge says 300.00 too much only afterwards.
Where a line does pass the loss (the same hire, lost 3 December) both sentences stand together and contradict: 700.00 too much, and
the same 700.00 "not charged".
Fix: show `over` whenever the engine says too much, naming the issued invoices that carry this rule's rent; and take what is
billed above the rent until the loss off `minimumLeft`. Test: the example, and minimumMoney on the first weekly invoice.
Such a minimum is not in the price form; it is set by a price rule written out, as in M2 and in the lane's own DATES_STEPS.

## Not blocking, MONEY OR STOCK

M6. Whether a minimum duration "had run out" is counted from the agreed start, also where the prices count from the hand-over.
Came with the repair. chargedComponents (quote.ts:525) makes its calendar from `evidence.anchor`; under `serviceTerm`, the usual
window of a day, week and four-week price, the engine prices that minimum from the first charged moment (`opening`).
Example: minimum five days. Agreed from 1 December 09:00, handed over 3 December 09:00, lost 6 December, pressed 10 December. Used: 4 days,
400.00. From 1 December the five days end on 6 December 09:00, before the loss, so the minimum is kept: 500.00 is issued, 100.00 more,
and the page says nothing. From the hand-over they end on 8 December. Needs a hand-over a day or more late and a loss in that gap.
Fix: use the opening of the pricing window where there is one stretch.

## Not blocking, OTHER

O6. Missed in round 1. A unit handed over before its agreed start and lost before it cannot be reported under a rule by the agreed
dates (or one that charges from the agreed start): "its end is not after its start". Nothing wrong is posted; the way out, changing
the start of the record, is not said for the agreed dates.

## Worked out by hand and right

- Billed ahead, every seven days: lost on day 3 of 1 to 21 December, draft of 1,000.00 becomes 300.00; on an issued 500.00 the rent is
  nothing and 200.00 is named.
- Weekly, first week issued, lost on day 3: only the price is billed, 200.00 named with its invoice. A credit then holds the undo.
- A minimum for each pricing window: the ended window keeps it, the window of the loss does not.
- Undo: invoice void, unit back at the same cents, booking open. Report again: new fence, same amounts, one new slip.
- Other companies and rules: without a standing report `withoutMinimum` is never set and chargedComponents, floorIn and the
  fence give what they gave; the plan digest is untouched. Another company: tenant from the trusted context, as before.
- Rights: chargeNow now also refuses a person who may not see prices, in words, and tells no figure.
- Tests: none weaker. "Half a report" moved to the end on a unit of its own; the new tests fail without the repairs (by reading).

## Not verified

- No test, control, browser, snapshot or type check was run. The lane's own figures (52 of 52, 21 controls) are claims.
- M5 and M6 are worked out from the code, not shown by a run.
- A rule that gives unused paid time back together with a loss; a due date typed on a draft that the press takes over; lock order under load.
- The merge gap the record names (a lost unit merged into another can be booked): known, not counted here.

## Count, round 2 only

Money or stock: 1 blocking (M5, came with the repair), 1 not blocking (M6, came with the repair).
Other: 0 blocking, 1 not blocking (O6, there in round 1, missed then).

# Round 1 (280d8d92ebdbfba979c4cbaed50006ecd47cd8cb), REVISE, in short

Money or stock: 3 blocking (M1 the commit guard booking_stock_paired dropped; M2 a minimum charged after the loss; M3 a draft under a
rule by agreed dates issued whole), 1 not blocking (M4 the loss of today). Other: 0 blocking, 5 not blocking (O1 a broken
sentence; O2 sight of cost; O3 four older controls without text; O4 one read for every record; O5 proofs missing).
The full text of round 1 is in the earlier version of this file on the review branch.

In round 1, by accident, a search showed one line of the orchestrator's notes saying that hidden examples exist and how many. No example,
and nothing of any other packet, was opened. In round 2 nothing of the kind was seen.
