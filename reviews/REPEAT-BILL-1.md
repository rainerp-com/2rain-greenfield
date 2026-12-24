Verdict: REVISE
09a8d28f201ca0961dabfbab674e75219827f75f

# REPEAT-BILL-1, code review round 2 (only what changed since 72e3e6600)

Read, not run: no test, typecheck or database was started by this review. Amounts below come from the formula in the code and from the lane's own tests as written.

## In short
B1 is cured at its cause, in the engine every press shares. T1 and T2 are there. One finding is left (M1): units ADDED to a hire that is billed every week by the cheapest combination can be billed far too little, or nothing, without a word. It needs a ruling and a sentence, not necessarily another engine. The record must also be brought up to date (R1).

## B1: closed
- `billedQuantities` (canonical-model/billing-charge-set.ts): the first invoice ever issued for a day decides its quantity, also after a void. A draft decides nothing. Nothing is worked out again from today's quantity.
- `calculate` (domain/billing/quote.ts): time is charged in stretches, each what it adds for ONE unit times the quantity of that stretch. A fee for each unit keeps the quantity of its own period.
- 2 units, then 3: 500, 500, 750, 750, 750, 750 in the unit test; on PostgreSQL by the run alone, and March 750.00 (not 1,250.00) by "Prepare what is due" and by Generate charges on the record.
- Lower quantity: 500, 500, 250, 250, 250, 250. Change and back: 500, 750, 500, 500, 1,250, 500. Parts of a unit hold.
- A draft lying there is made again at 1, 4, 2, 1 units; it cannot be issued in between, because every edit moves the record's revision.
- Voided February: billed again once at 500.00, with the reason on the line and in the press note; April is 750.00 after it.
- The run no longer stops for ever on such a record.
- One-off hire billed along the way: invoiced weeks stay, a lower quantity is right. A higher one: see M1.

## Without a changed quantity: not one cent different, by reading
The new evidence key is left out twice (billing-quote.ts when the days have the record's quantity, `otherQuantities` when they have the band's), and without it `stretchesOf` gives null and the old multiplication runs. A test compares the input digests. `unitThrough` rates the time as the main loop does: same windows, terms, cap, floor and discount.

## M1 (medium, silent): added units ride on the price the first units have reached
One stretch with day 100.00, week 400.00, 28 days 1,000.00, billed "Every 7 days from the start" (a choice of the price rule form). One unit costs 400, 400, 200, 0 a week. One unit for three weeks, all invoiced, then 3 units from week 4:
- Now: week 4 adds 0.00 for one unit, times 3 = 0.00. The two new units are free for that week. There is no line, so no word on an invoice, and the run has nothing to report. By their own week price they are 800.00.
- Added a week earlier: 2 x 200.00 instead of 2 x 400.00 in week 3, then nothing in week 4. The line then says "this bill adds ...", but not that the new units were priced as if they had been there from the first day.
- Before the cure this was 2,000.00 too much and visible. Now it is too little and unseen, with nobody watching.
The unit test "one stretch from the first day, billed every week" holds exactly this rule (one unit's cents times the units), so it is a choice, but neither the record nor a person's page says it. It follows the letter of the ruling, and the ruling did not look at this case.
Wanted, either:
(a) a ruling that added units join the running stretch, plus the sentence on the line, AND words where a finished period adds nothing or less although the quantity went up (run item and press note), with a test for both; or
(b) added units counted from their own first day, with a test at these amounts.
Until then the cheapest safe form is: for a rule with several time prices, a quantity that went UP inside a stretch already invoiced is left to a person, in words, by the run and by "Prepare what is due".
A plain price per month, 28 days or quarter is not touched by this.

## R1 (must be done before the join): the record is of the code before the cure
- The table still says that 2 units becoming 3 "the run stops in words".
- It says 14 `rb1-*` controls; there are 19. The `record-claim` head is 7fc04cfb5.
- No gate, control or digest result is written for 09a8d28f2. The ruling asked for them with real results.

## The two wanted tests
- T1: yes, on PostgreSQL. Three invoices, one yes, three entries, the total that was read; and two with one refused by the books: one issued, one entry, both results said ("Issued: 1, CAD 250.00. You had checked 2, CAD 500.00.").
- T2: yes. `rb1-coverage-lock` (a person and the run both waiting at the record's charges) and `rb1-key-without-charges`.

## Controls
19 of 19 mutated texts stand exactly once in their file at this SHA; each names its test and the message it dies with. Five are new or rewritten for the cure and fit it. The older oracles that changed (billing-orders-world, billing-dates-orders) became stricter: every day is now compared at the quantity it was first invoiced for, where only the sum was compared before. Not weakened.

## The eight notes of round 1
N1 closed (says how many could not be prepared). N2 closed (said to be out of date, no tick). N3 closed (an earlier period left out at the review holds back the later ones). N4 closed (corrected words are no change). N5 closed. N6 closed in the form's words. N8 closed.
N7 open, small: a record moved to a stage that is not billed, before its last period was prepared, is still not named; the record does not list it as a limit.

## New small notes
- S1. An invoiced line that kept no quantity (written before BILLING-FOLLOWUPS-1) counts at the quantity of now, also when it was NOT voided. After a change its months are billed again, as in B1, and the words cover only days billed anew. Test data only today; let the run and both presses stop in words there, or list it.
- S2. billing-quote.ts leaves out the days whose quantity equals the RECORD's, while the engine rates the BAND's (from actual use). If those two ever differ, days invoiced at the record's quantity lose their entry and are billed again. I found no way to reach it (mixed legs are refused). `otherQuantities` alone is enough; or compare with the band.
- S3. A usage price whose included amount grows with the billed units (`perBilledPeriod`) still takes the quantity of now for invoiced periods. More units: refused as negative, loudly, and the record then waits. Fewer units: Generate charges adds usage for an invoiced month; the run stops in words. Not offered by the price rule form. List it as a limit or cure it.

## For the join
- FEE-28-1 (6d0303049, accepted) conflicts as listed in round 1: billing.ts, booked-record-draft.ts, component-registry.ts, staff-design-screen.ts, ci.yml, package.json, reachability-producers.ts. `chargeReasons` in billing-generate.ts now has more changes: read it by hand although it merges. Its percentages must be tested with a changed quantity.
- `billingReleaseMismatch` needs both readers, 196 and 204. PAUSE-RENT-1 also has a migration 0272.
- One architecture test is red by the lane's own word: 304 shards, 33 in one evidence download of at most 32. `pack-postgres-shards --repack` gives 300.

## Not verified
Nothing was run. The full run, the browser, and the speed of the extra read behind "out of date" on a long list.
