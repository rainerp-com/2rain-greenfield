Verdict: REVISE
cbe8f29173d5973579e0eeb36b7506d2782c8bc4

Read by git only, the difference since ae6985a101. No suite was run. The rule of the first cure was worked out again in a small script of my own. Musts 2 and 3 of the first read are cured. Must 1 is cured but for one edge, and there the harm is the same. One must, one line.

## Must
1. **A change that moves the clock back by exactly 24 hours is still accepted, and a day comes back.** `business_calendar_change` and `daysFollow` look only at the day the new calendar gives to the first moment. Where that moment is the very START of the day before, the new calendar has that whole day once more. Example, a change on 20 January 2027 from Auckland 00:00 to Los Angeles 03:00 (the test tries 04:00, which is refused):
   - the change begins at 11:00 UTC on the 19th, and that is 03:00 on the 19th in Los Angeles: day 19, "the day before", so it is accepted;
   - `untilDay` in `calendar_spans` and `calendar_for_civil_day` look at the moment just before, which is day 18 there, and give the 19th to the new calendar;
   - stock and books have 48 hours on the 19th. The range of the 19th, as `booking_day_begins` and the reports of `calendarOfDay` make it, holds only the last 24. The first 24 fall into the range of the 18th.

   Tokyo 00:00 to Los Angeles 07:00 in January is the same. The form offers full hours, so the exact 24 is easy to meet: over all pairs of clocks and hours it offers, about 590 of 223,000 accepted changes are wrong, on each of three dates tried. A version can never be taken back.

   Cure: ask it of the moment just before the change as well, in both places:
   `business_day_of(zone,day_begins,starts) NOT IN (first_day,first_day-1) OR business_day_of(zone,day_begins,starts-interval '1 microsecond') NOT IN (first_day,first_day-1)`.
   In my script this refuses every wrong one of the three dates and not one that is right. Add Auckland 00:00 to Los Angeles 03:00 to the test as refused and 02:00 as taken, and a control that takes the second half off.

## Shoulds
1. **The form's own refusal has no test.** `daysFollow` can be taken out and everything stays green, for the test asks the database alone. One line in the list "what does not fit is said beside the form" of `calendar-set-button.test.ts` does it.
2. **A zone the database does not know now ends in a raw error.** `daysFollow` uses the zone before `business_calendar_change` can say `calendar.timeZoneUnknown`, so the sentence written for that is not reached from the form. Let `daysFollow` pass its error through `inWords`, or ask `pg_timezone_names` first.
3. **The cure of must 3 is proven only in its helper.** `calendarAt` has a test, but nothing asks a company's program for the day of a moment before a change. The new unit test passes any file that imports `day-spans.js`, so `companyDay` could go back to the zone of now unseen. The same holds for `asOf` in `companyDays`: right by reading, no test.
4. `companyMoment` in the same file still tells an old moment with the clock of now, while its comment says "the offset the company's clock had then". It is the right moment, with its offset, but a program that cuts the date off it gets another day than the books. Use `calendarAt` there too, or put the comment and the record right.
5. `copy-day.ts` line 351 says "moved on ..." with the zone of now. Only words, but it can name another day than the books beside a day that is told rightly.

## What was asked
- **Must 2, the right.** Cured. `dayOf` asks `business_calendar_read` and `business_calendar_spans`, which ask the same live membership. `schedule_calendar` is gone from the file. The record names the `bill-first-*` tests as green but one, and says that one is red the same way before this work; I did not run it.
- **Must 3, a company's program.** Cured. Zone and hour are chosen by the moment, from spans read in the same snapshot. `businessDateOf` in `grouped-aggregate-v2.ts` also makes a day in JavaScript, but only tests call it.
- **`calendarAt`.** Right at the edge: a moment equal to `until` is of the next calendar, as in SQL. Without spans it gives what holds now.
- **`companyDays` with `asOf`.** Right: the first span that ends after `asOf`; without `asOf` the day comes from the database as before.
- **The closed period.** Only the words of the refusal changed, never whether it refuses. The end of a closed day just before a change is told by the calendar before it. A failed read still leaves the refusal standing.
- **Order in `business_calendar_change`.** The check comes after the lock, the owner, the form sent twice, the offered days and the zone, and before anything is written. A form that was taken answers as before.
- **The migration.** No new function, right, login or table since the first read; the picture of the database has the changed text.
- **RULE ZERO** holds.

## For the owner
Nothing new. The owner's yes of 31 December to open `setCalendar` in the real sign-in is not built at this commit: the record still says it stays closed. The agreement `calendar-set-opens` makes the opening, with its three tests, part of what is read. So the next read takes the cure above and the opening together.
