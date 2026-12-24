Verdict: ACCEPT
cf70dc058b648550b5768e1afbae550ee0203e52

Code review, round 2: only the changes since 64ac96ee4, against round 1 and the ruling of 24 December. By reading; nothing was run. Round 1 stands in this file's history.

## The two blockers are closed at the cause
**B1.** `booking_time_invoiced` now asks `least(period_end, issued_at) > at_time`: an invoice settles the time that had passed when it was issued. "Charge again" now is therefore always accepted; an earlier moment is refused only inside settled time. Replayed at 100/400/1,000 with 12 %:
| Case | Charged days | Amount |
|---|---|---|
| billed day 17, stopped 18, on from 20, back day 40 | 38 = 28 + 10 | 1,000 + 700 = 1,700.00, and 204.00 |
| on again at once | 40 = 28 + 12 | 1,800.00 + 216.00 |
| entered on day 30, from day 30 | 28 | 1,000.00 + 120.00 |
| also stopped 22 to 25 | 35 = 28 + 7 | 1,400.00 + 168.00 |
| stopped 18, issued 19; from 18.5 refused, from 19 | 39 = 28 + 11 | 1,800.00 + 216.00 |
| early bill voided, then on again from day 20 | 38 | 1,700.00 + 204.00 |
The issued rows are compared before and after, and Issue against "charge again" is pressed together.

**B2.** The readings are asked for inside the calculation, before the unmatched charge is raised, and only the missing ones. Replayed: 210.00 and 400.00 issued, down day 2 to 4 entered on day 8: "a reading is needed at ..." for both, then for one. With 125 and 130: 25 + 50 - 40 = 35 hours, 350.00, so 50.00 is a credit; week 2 bills 360 - 210 = 150.00 and 300.00. Tested through Generate.

**Small points:** hours of a past period are named as a credit, also while the hire goes on; the review of a planned stop says which minutes stay uncharged. `GATES_HERE` is still open, see below.

## Asked: is a day billed twice, billed though paused, or skipped?
No. Time is one running total from the first day, over charged days only, less everything billed. A pause around or after an early bill moves the later days and never a sum; the late entry (days 4 to 9 down, billed 1,000 on day 17, back day 40) is 35 days: 400.00 more. A period that is passed because it costs nothing leaves no gap: the next one is rated from day 0 again.

## Before the join, not code
- Fill `GATES_HERE` with the finished runs. My verdict is on the code; without green runs it does not join.

## Can follow (no money lost)
- **The second early bill needs two presses on the record.** In the first example the periods are days 0 to 28, 28 to 30 (nothing to pay) and 30 to 58. If the unit stays out, the 28-day price is reached again on about day 46. The new loop in `reviewCharges` passes only periods that have closed, so the first press says "Nothing new to charge. Everything due so far is already on an invoice", although 1,000.00 is due; it moves the mark to day 30, and the second press bills it. The list presses until nothing is due and gets it at once; day 58 bills it in any case. Fix: when the loop ends with nothing to add, ask `early.ahead()` as the loop above it does. One test: day 46, one press.
- "Choose the moment that invoice was issued" does not name that moment.

## Controls
19, each mutated text there once, each named test exists. `pr1-early-bill-blocks` and `pr1-late-readings-asked-last` remove exactly the two fixes.

## Joins (all three also change migration numbers: 0272 is used by each)
- **CREDIT-AHEAD-1** (conflicts in `arrears.ts`, `billing-generate.ts`). Its guard must stop only the giving back, not the passing of a period that costs nothing: `while (cycle && isPaused(use) && !addsToBills(quote) && !(hasBillingUnusedTimeCredit(plan) && takesBack(quote)))`. Keep `endedStillTooMuch` beside its own credits, and `!ahead` in `standing`. Replay 1,700.00 with its rule on, and once with its credit already given on day 18 before the charge goes on from day 20.
- **HIRE-CORRECT-1** (restates `booking_fulfil`, `booking_apply` and `booking_owner_live` from the old text). Take this packet's text and add its lines, above all: `why`, the overlap check with `a.reason=b.reason`, the void of a pause that is still open, and the planned stop taken off by a return. **New case:** a stop planned for day 12, a wrong return on day 9 (which voids the stop), and the return taken back: today's HIRE-CORRECT text reopens pauses that ended with the use, not a voided stop, so rent would run on past day 12 unseen. Restore it, or say so before the yes. A corrected return must also move the end of a stop: stopped day 10, back 13, corrected to 15 stays 300.00.
- **REPEAT-BILL-1** (conflicts in `chargeReasons`, `billing.ts`, `billing-refusals.ts`, `quote.ts` imports). `chargeReasons`: the lead holds its quantity words, the early words and the pause words, and the early way out also asks `!paused.size`; percentages keep their own words. Its daily run must show `billing.pauseNeedsReadings` as a reason, and meets the two-press case above: let it go on until nothing is due.
