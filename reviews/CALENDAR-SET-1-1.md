Verdict: REVISE
ae6985a101e32cdf84e8b1675751b4ebdb7afb44

Read by git only, the whole difference from a9c5e3fc58. No suite was run. For must 1 the arithmetic of the migration was worked out again in a small script of my own. Three musts, all small.

## Musts
1. **A change of 24 hours or more loses a day, or lets one come back.** The form offers every zone together with every hour from 00:00 to 12:00. When zone and hour together move the clock by a whole day, days no longer follow each other. Worked out for a change on 20 January 2027:
   - Los Angeles 04:00 to Auckland 00:00 (the same for Edmonton 12:00 to Tokyo 00:00): stock and books go from the 19th straight to the 21st. `untilDay` in `calendar_spans` and `calendar_for_civil_day` still give the 21st to the old calendar. A report over the 21st finds nothing, although the books have 23 hours of entries on it, and a report over the 20th shows those entries.
   - Auckland 00:00 to Los Angeles 04:00: after the 19th comes the 18th again for an hour, and then the 19th once more. A report over the 18th also takes the whole first 19th.

   A version can never be taken back, so such a day stays wrong. The test tries six changes, none of them this far.
   Cure: `business_calendar_change` refuses when the day the NEW calendar gives to the first moment is not `first_day` or the day before it, with words in `REFUSALS` and `refusal-words.ts` ("too far in one step; change the zone first and the hour later"). Say it in the review of the form too, before the yes. Test both directions, with a control.

2. **`copy-day.ts` now asks a stricter right than before, and stops where it worked.** `dayOf` moved from `business_calendar_read` (any live membership of the company) to `platform.schedule_calendar`, which asks `schedule_member`: an active row in `staff_accounts`. Who has none gets the raw error `schedule.unavailable`, and the whole press stops. That is every person of the local demo (`TASKS-SURVIVE-1.md`: the demo identity has no staff account) and an AI employee. It is asked for each supplier's bill whose goods came in (`goodsOfBill`), and for goods dated after a last movement. By reading, `test/postgres/bill-first-beside.test.ts` ("the goods stand on a later day than the bill") turns red: it presses as the demo's manager. The record names no bill-first test among those run.
   Cure: use `calendarOfMoment` with `daySpans` and `companyAccountHorizon`, as the other places do. Then run the two `bill-first-*` tests.

3. **A forgotten reader: `company-query-read.ts`, `companyDay` (line 204, used at 366).** It works a day out of a moment in JavaScript, with the zone and hour of now. After Toronto to Vancouver, a record of 01:00 on 10 March is handed to a company's own program as 9 March, while books, lists and reports say the 10th. Such a program proposes money by that day. The record says "everywhere", and the form promises that no figure of a day that has begun moves. `day-spans.test.ts` cannot see it, because it only looks for `AT TIME ZONE`.
   Cure: choose zone and boundary by the moment from the spans, in one helper beside the two of `day-spans.ts`. Let the unit test also refuse a day worked out in JavaScript from `boundary`.

## Shoulds
1. `companyDays` with `asOf` (`condition-sql.ts`) works out "today" for that moment with the zone of now. A list opened just before the change and paged just after it can get another "today" on its second page. Take the calendar of `asOf`.
2. "It holds for every company of the business" is not true for another company with a calendar of its own. Nobody can make one today; put the words right when that opens.
3. The calendar page and the booking window draw a whole range in the zone of now, also days before a change. They name the zone, so nothing is told wrongly, but the record should say it.

## The questions of the handoff
- **Can a dated day move?** Stored days do not: entries, stock and hours keep a day of their own, and a change starts at least ten minutes ahead. What is worked out again from a moment is right in the places named in the record, but for musts 1 and 3. I did not follow whether anything can be posted with a moment that lies ahead of a change.
- **One day for one moment in stock and books?** Yes, both use the same version and the same arithmetic. Must 1 is about their order and about ranges of days.
- **Two at once, twice, end of a day.** The row of the calendar is locked first and everything after it is read anew. The second form is told `calendar.changedSince`, the same form answers with what it did, and the writer checks the start of the day once more.
- **Who can call.** Only `north_star_runtime` has the four functions. Standing and change ask for an owner before anything else, never an AI, automation or worker login; others get 42501 and learn nothing. `business_calendar_spans` asks what reading the calendar asks. `business_calendar_of` tells the business its own calendar, as the readable copy did.
- **Companies and environments apart.** Tenant, environment and person come from the trusted settings. A second environment or an own calendar of this company stops the change.
- **Open in the real sign-in?** No. `engineAction` inside `addPopupActionRevision` is still a closed part (last text in 0445), and nothing here touches that list.
- **The migration.** The list in the record is complete: one table, four functions, two inner ones, twelve said anew. Each replacement counts its matches and stops on another text, so it must stand after every migration that states one of them again.
- **The test and control of 0073 that went.** Rightly so: their reason was the readers of the frozen copy. What still reads it is the provisioning and `reconcileInventoryScopeToPointer`, which hands the provisioning its own copy back.
- **RULE ZERO** holds: one act of the catalogue, no page, trade or record type by name.

## For the owner
Nothing new. The question already on the board (may an owner use this button in the real sign-in) should wait until the musts are cured.
