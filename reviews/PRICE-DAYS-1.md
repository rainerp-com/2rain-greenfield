Verdict: REVISE
d4669c20a73a28009fae4fe3dea9c9a16cfa420f

Design read (money) of the note and of the price engine already on the branch, against base 2d55460ef. Read only: no test was run, the figures below are worked out by hand from the code.

## Blocking

1. **A monthly price with included use charges use that the rent already paid for.** A charged day belongs to the month in which it begins, but metered use is cut at midnight on the first (`calendarMonths` gives the window, `daysOf` the days). When the last charged day runs over midnight into the next month and the hire ends in it, that next month has active use and no charged day. The time loop skips it before it grants anything (`if (!segments.length) continue`, before `winning.set`), so an allowance `perBilledPeriod` finds no block and is 0, and every unit used there is billed.
   - Example: 930.00 a month with 200 hours included, 5.00 for each hour over. Out 11 June 17:00, back 1 July 16:00, 100 hours used in June and 8 on 1 July.
   - Rent: 20 days of June, 620.00; July has no day of its own. Right.
   - Hours: June includes 200 x 20/30 = 133.33 and 100 are used: 0.00. July includes 0 and 8 are used: **40.00 charged**. The day of 1 July was paid in June and 108 hours are fewer than the 133.33 bought: it must be 0.00.
   - It is new: before, the window and the charged days had the same edges, so active time always had a block. And it cannot be avoided: a new rule with a month price alone MUST go by the calendar (`newPlanShareProblem`), and nothing refuses such a meter beside it.
   - The same shift without the zero: out at 17:00, back on 10 July 09:00. The hours of 1 to 10 July stand against 9 days of July, and the tenth day's hours were granted to June, where they expire.
   - Cure, one of two. (a) Let the use of a charged day count in the month of that day: the meter period of a calendar month runs from the unit's first charged day of that month to the end of its last one, the same edges `daysOf` uses for the rent. (b) Refuse `perBilledPeriod` beside `calendarMonth` in words when the change is made, and name what goes instead (an allowance for each invoice period). Then a test with the figures above, and one control, since it is money.

## Looked at and found right

- (a) The sum. Charged time only grows, each month is rounded up by itself and never passes its own length, and the line is rounded once on the whole: a later bill is never negative by this change, and the bills add up to the whole. Out 11 June 10:00, billed at midnight on 1 July: 20 days, 620.00; the day begun on 30 June is not charged again in July.
- (b) An exchange stays one line on one count of days, so the day of the exchange counts once. Extensions, a corrected return, time billed ahead and given back, and a changed quantity use the same count. A unit added in the middle of a running day is refused, as before.
- (c) Days of 23 and 25 hours, February 28 and 29, New Year. Out 30 June 23:00, back 1 July 22:00: one day of June, 31.00, as the words say.
- (d) The books: the total through each midnight is asked of the same engine, so each day of July carries 30.00 and June keeps 620.00. A price worked out ahead for the planned dates uses it too.
- (e) Old rules: no value is added to them, a block used whole is still price x 1, and the new sizes stay out of the stored result. A record half billed under the other form is refused (`otherFormLines`), never given a difference.

## Filed (no further round for these)

1. A least amount `perPricingWindow` beside the calendar month counts once for each month touched: at least 300.00, 30 June 09:00 to 2 July 17:00 (3 days) comes to 600.00, the same 3 days in mid-month to 300.00. It is what the rule declares, but the approver reads only "perPricingWindow". Say "for each calendar month, also one that is only touched", or refuse it as is already done for time billed in advance. The default, once for the whole hire, is right.
2. An allowance `perPricingWindow` has the same midnight edge as point 1, by hours and not by days: 200 x 16/744 = 4.30 hours for 1 July, so 18.49 is charged. An allowance for each invoice period does that today. Best cured or refused together with point 1.
3. The refusal for a half-billed record still offers "put the earlier billing rules back". For these rules that is now refused as a new plan of the old kind. Take that way out of the sentence here, or let exactly the earlier plan come back.
4. The form warns that a month rule made again stops the billing of running hires until their invoices are voided. The words for a share of a week do not say it, though the same refusal applies.
5. The week and 28-day rule of the example is a ladder without a ceiling: 27 days cost 1,350.00 and 28 days 980.00. Out 4 June, billed at the end of June, back 2 July: 1,350.00 is billed and 980.00 is owed, a difference of -370.00. The old rule does the same; the owner should see it once. The cheapest combination with the same share of a week costs 980.00 from day 20 on.
6. A share of a week together with "invoice as soon as the 28-day price is reached" stays refused, in words. The reason given, "the price moves with every minute", is no longer true: it now moves with every day.
7. Now impossible, each refused in words: a begun month charged whole for a month price alone (5 to 14 July at 930.00, now always 300.00), and in one rule a month price alone beside a second time price with days. Two rules do the second. Both follow the owner's "one way".
8. A stop over the end of a month can count one more started day than the same stop inside a month: stopped 29 June 12:00 to 3 July 12:00 with days that begin at 00:00, the two half days are one in June and one in July; inside July they add up to one. Both can be defended; one sentence in the record.
9. No form offers a share of a week: only the assistant or a rate plan written out. Say so in the record, since the owner's first example cannot be clicked.
10. A draft saved before this change and approved after it is not asked for the new values. No customer has one; one line in the record.
11. The design note does not name the meter, the least amount for each window, or what the approver reads for them. Add a line for each once point 1 is settled.
