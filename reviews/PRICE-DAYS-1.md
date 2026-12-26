Verdict: ACCEPT
560e15878e21fbd6f759eef148187f3d68a77fa1

## Delta 57ba35287..560e15878

Read only, no test run by the reviewer. Read: the whole difference in packages, tests, controls and the record, against the second session of the brief. No file or commit on the branch holds a note called "FOR THE LANE"; the brief's second session was taken as that note.

**Blocking: none.**

- **Amounts, day counts, due moments: none moves.** `cover.ts` only adds `shared` to each block; `part`, `covered` and `price` are computed as before. `quote.ts` adds `begins` and `whole` to `timeShares`, and asks the calendar only for days it had already asked for. `billing-generate.ts` changes only what `chargeReasons` is given; the set of charges, its days and the planned sum are untouched.
- **Old rules replay to the cent and by bytes.** The trace names `period`, `price` and `covered` one by one, so `shared` does not enter it. `timeShares` stands outside `resultDigest`. A rule without `partialBy` has no `timeShares`. The fixture of quotes from before is unchanged.
- **A share of an hour alone is possible again:** 2.5 h at 40.00 = 100.00 by `partial`, `partialTime` and the prorate combination, each in the unit test. A share of a day alone stays refused, and so does a share of a week or longer without `partialBy`.
- **No refusal is new.** The one changed condition refuses less than at 57ba35287: a rule with a share of an hour and nothing else shared now passes. Rules approved before are still never asked.
- **Figures, worked out again from the code:** 9 days 350.00 + 2/7 = 450.00; 8 days 12 hours are 9 days, 450.00; 30 days 980.00 + 2/7 of 350.00 = 1,080.00; 11 June to 1 August 20/30 + 31/31 of 930.00 = 620.00 + 930.00.
- **Filed 1 cured.** Months are left out of the words only when standing lines cover the beginnings of their first and last day and everything between, what is left is one stretch, and the months left out cost exactly what is billed before. The lines read are the ones that sum is made of. In every other case all of it is told with what is billed already. February voided says February, in the unit and the PostgreSQL test.
- **Filed 2 cured.** 27 days charged at the 28-day price say "4-week rate 980.00". A calendar month is always charged by its share, so it keeps "31 of 31 days".
- **Filed 3, 9, 10, 11 cured; 4 and 6 stand in the record.**
- **Controls.** All 177 control texts in the test evidence that point at the changed source files are found exactly once in the new code. `rc1-planned-called-billed` was changed for the moved line only and still takes the planned lines away.
- **Runs.** Both PostgreSQL runs named in the record (51883635213, 51883637530) are green at 728be27cc; after it only the staff review's list of fields and the record changed. The other gates are as the lane wrote them. Unit part 3 was not run whole again after that list was cured, so the batch's full run must show it.

The review of 57ba35287 follows as it was written.

---

Verdict at 57ba35287: ACCEPT
57ba352875ceb8d6f102e6df4f2e4df0a9e2fb2c

Code review (money) against base 2d55460ef. Read only: no repository test was run. The figures were worked out by hand from the code and with a small count of my own. The packet's Gates are still empty, so this verdict says nothing about the test runs.

## Blocking

None. No wrong amount, no day billed twice or left out, no changed old bill and no crash in billing was found.

## Filed (no further round; 1 and 2 are read by the customer and are best cured before the join)

1. **A voided month billed again can name the wrong month.** 930.00 a month, January, February and March billed, February's invoice voided, Generate again. The amount is right (930.00, for February). The line says "March 1 to 31: 31 of 31 days of 930.00 = 930.00". `shareChargeWords` leaves out the first months whose sum equals what is billed: 1,860.00 is January and March, but it is read as January and February. Cure: leave months out only when the live lines cover those very days; otherwise tell all of it with "1,860.00 is billed already".
2. **A long price charged whole is told as a share.** Week 350.00 and 28 days 980.00, the cheapest combination, a part week by its days, 20 days. The amount is right (980.00). The words are "20 of 28 days of 980.00 = 980.00", which is false. The same with `capAtNextTier` (27 days), and with a month charged whole beside a shared week. Cure: say "of" only for a block that was charged by its share, else the price as a whole one.
3. For the owner: **a new rule can no longer charge a part of an hour or of a day.** 2.5 hours at 40.00 could be 100.00 (`partialTime`, by the assistant or a plan written out; no form had it); now 120.00 is the only way. The design note says so and the design read let it stand, but the owner's words were about a share of a LONGER price. Add it to "For the owner". If he wants it, `newPlanShareProblem` lets a share of an hour alone pass.
4. Hours by meter READINGS beside a calendar month, with an allowance per window or billed period, need a reading at the turn of the month at the clock time of the hand-over. Out 11 June 17:00, back 10 July with readings only at both ends: rent 890.00 is billed, the hours wait for a reading of 1 July 17:00. Before, that hire lay in one month and was settled at the return. It is shown as pending, not lost. One sentence in the record; an allowance for each invoice period, billed at the end, needs no such reading.
5. An allowance for each INVOICE period (`perCycle`) is still cut at midnight: 8 hours on 1 July against 200 x 16/744 = 4.30 are 18.49. As before this change; the design read named it.
6. A share of a week by started days: units added at the first of a month, when the days begin at another hour, are now refused (`quantityAdded`), as for a price per day; by the time used they were taken. For a monthly price by the calendar they are taken and right (June 620.00 for one, July 1,860.00 for two).
7. A quantity that is not whole is told as a fraction ("x 5/2").
8. The replay of a stored quote takes at most 4,097 day boundaries, and under the calendar month those of all units with an hour of their own are put together: 12 such units for a year are about 4,400, and `replayBillingQuote` would refuse. Only tests call it today.
9. Control `pd1-share-by-time-used` says "425.00 instead of 450.00". With the mutation 8.5 days still cost 450.00; it turns red on 27.5 days (1,400.00 for 980.00). The protection is real; correct the sentence.
10. `newShareProblem` has no test through Customize itself, only its inner function has. `test/unit/pricing-opening.test.ts` compares the page's opening with the engine's for every window but the new one.
11. A comment in `occurrences.ts` names `daysOfMonth`; the function is `daysOf`.

## The design read's point: cured

Out 11 June 17:00, back 1 July 16:00, 930.00 a month, 200 hours included, 5.00 over, 100 hours in June and 8 on 1 July. Rent 620.00. June's use now runs from 11 June 17:00 to its last charged day's end, clipped at the return (`meterWindows`); July has no day and so no use of its own; the allowance is 200 x 20/30 = 133.33 against 108: **0.00**. The same for `perPricingWindow`. 141 hours: 7.67 over, 38.33, once. Back 10 July 09:00: July has 9 days, 58.06 hours; 60 used are 9.68. Each unit has its own edges. At midnight on 1 July June's use is not closed yet and comes with the next bill, or with the last one when the hire ends.

## Checked, with the figures

- **Share of a week** (350.00, 28 days 980.00). Whole periods from the longest down, at least 350.00: 3 days 350.00; 8 days 400.00; 8 days 12 hours and 9 days 450.00; 27 days 1,350.00; 28 days 980.00; 29 days 1,030.00; 30 days 1,080.00. Cheapest combination: 19 days 950.00, 20 to 28 days 980.00, 29 days 1,030.00, 30 days 1,080.00. The drop from 1,350.00 to 980.00 is the old ladder's and stands in the record for the owner.
- **Calendar month** (930.00). 11 June to 1 August 620.00 + 930.00. Out at 23:30 the same: 20 and 31 days. 30 June 23:30 to 1 July 22:00: one day of June, 31.00. 31 January 09:00 to 28 February 09:00: 30.00 + 896.79. A whole February 930.00 with 28 and with 29 days; 15 to 29 February 2028 481.03. 17 December to 11 January 450.00 + 300.00. Over the clock change of March 660.00 + 124.00, a whole November 930.00: days of 23 and 25 hours are one day, each measured by its own length.
- **Rhythm.** The bills are differences of one running total whose started days only grow, rounded once per line: 1,550.00 at the end, 620.00 + 930.00 by month, 860.00 + 690.00 every 28 days. A cut in the middle of a day charges that day once. "As soon as the 28-day price is reached" stays refused beside a share.
- **Corrections.** Return from 14 to 12 July (out 14 June, 09:00): 917.00 to 857.00, a credit of 60.00. A later return adds its days. A start moved into an earlier month leaves June on the prices it was billed at (`movedTermPins`, by its midnight opening).
- **Late hand-over, exchange, several units.** Days count from the unit's own first charged moment; an exchange stays one count. A stop over the end of a month rounds in each month, as recorded.
- **Billed ahead.** June 620.00, July 930.00 at its opening; back 10 July 12:00 (out at 17:00): 9 days, 270.00, credit 660.00.
- **Books.** `owedThrough` asks the same engine: 30.00 for each day of July, 1,550.00 in all.
- **Prices.** The first month takes the prices of the start, each other month those of its midnight. A price agreed inside a month, also between midnight and the first day's hour, counts no day twice.
- **Old rules.** Without the new values `chargedPart` returns what was used, no window has a month, no word is added; plan bytes, digest, trace and result are as before. A record with an issued line of the other form is refused in words, a draft is made anew. A plan already live is known by name and version and never asked; the same name and version cannot be added twice.
- **Least amounts.** Per window: once for each month touched, and the approver now reads it. For the whole hire: once, said on the last share.
- **Another company.** The pins of the application, release, prompt, choices and approver's text are unchanged; only the shared guide to the rate plan form (schema and words) changed.
- **Controls.** Each of the six turns red through the code it names (see Filed 9 for one sentence); the four repaired ones follow moved code only.

## Runs wanted on GitHub

`test/unit/price-days`, `rate-card`, `calendar-month-bills`, `rate-start`, `company-rule`, `proof-refusals`; `test/integration/billing-quote` and `billing-rules`; on PostgreSQL `price-days`, `price-days-before`, `proof-hire-plans`, `calendar-month-bills`, `owner-clicks-calendar-month`, and the five that use a price per month alone and were not changed here: `prepared-bills-changes`, `prepared-bills-quantity`, `prepared-bills-release`, `sales-tax-form`, `sales-tax-live`. The six new controls and the four repaired ones.
