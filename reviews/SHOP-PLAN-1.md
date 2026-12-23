Verdict: REVISE
1b93a7ab533f8ebe0fff7cb109704c5af5d459b5
Design read: GO WITH CHANGES

By reading only, against origin/packet/BATCH-263 (088454c48); no code was reviewed for landing. The shape is right: a view, one pure function, no table, nothing moves by itself. **One answer has to change: bookings must count (1).** 1 to 6 are binding for slice 1, 7 and 8 for slice 2.

## Slice 1
1. **Leaving bookings out plans a machine twice, and the reason given is not so.** The working hours come from the `resourcePlan`, and that exists only on a booking role of the resource (its unit Holds). So every resource in this plan is one that can be booked. A saw booked all Tuesday would be shown with 6 free hours, and a sentence under the page does not stop a promise. "The runtime may not read them without a new grant": it may. `platform.booking_resource_window` (0110) is granted to `north_star_runtime`, answers exactly this ("Busy" for what the person may not see), and `booking-window.ts` calls it for today's booking timeline. Its limits: 32 days, 20 resources, 1,024 uses a call, and it asks for a released window query. So:
   a. Take booked time off each day, by that function. The query it needs is the one the booking rows change already makes; if an app has none, this change makes the same one under the availability read right that already exists, and "no query" leaves the design. If the lane finds that this does need a wider right, stop and ask; do not ship the plan without it.
   b. A record's OWN booking on that resource is its fixed time: count it once, not as a booking and again as work.
   c. "partial" (over 1,024 uses) or a refused read: no plan and a sentence, never "free".
   d. Test: saw booked Tuesday 08:00 to 14:00 by a record the person may not see. Your example then gives: Mon B 5 + A 1, Tue nothing, Wed A 6, Thu A 5; C takes 8 h on Fri 6, 8 h on Mon 9 and 4 h on Tue 10 Nov.
2. **A machine that is down still gets work.** Capacity reads hours, days off and "at once", not the blocked status (`declareResourceBlock`, UNIT-DOWN; 0110 returns it as `capacity: 'blocked'`). A blocked or archived resource has 0 hours, and its work stands under "Not planned: the saw is Down".
3. **"Other work" must give away no more than a diary.** The existing busy spans are joined together before they are shown. Do the same: ONE number of hours for each resource and day, never one entry for each hidden record (its size, order and number say a lot about another company). Only for a resource the person may read. Waiting for hidden work says "waits for other work", without a date of its own. The program reads these hours beyond the person's own List: keep it in one place, returning sums only, with a control that turns it into names.
4. **The timeline's read cannot carry this.** It gives 20 resources a page and at most 512 bars that overlap 31 days. A plan needs ALL open records and all resources they wait across, or a record on the next page waits for nothing and starts too early. Say which read is used: one set-based statement for each record type under one snapshot, never one read for each record. Prove 1,000 open records on 40 resources with waiting chains against the page's budget (the brief says 300; the limit is 2,000), and prove that page 2 shows the same plan as page 1.
5. **Hours done.** `time_seconds_for_records` counts ended entries only. A clock that has run since 08:00 is not taken off: say "a clock is running". It also returns NO ROW where the right is missing: that is "hidden", never 0.
6. **Waiting.** Work that waits for a record in a stage of no group (cancelled), or an archived one, is "Not planned" with that reason, not free to start. Waiting for something Done is satisfied. Show on a late record which work holds it up.

## Slice 2, "Use these dates"
7. **The digest would always be stale.** "Today only what is left of today's hours" changes every minute, so the plan shown is never "still the same". Bind the digest to what would be written (record, revision, dates) and to the facts read, and round today's rest to a stated step. A person who cannot see the hours done sees later dates: for them the button is refused, because they would write a plan nobody else sees.
8. **Dates that mean something else.** The planned dates may be the dates a booking takes its hours from (`periodFrom`), the dates a price rule bills, or what a workflow waits for. Writing them all at once would then change rent or split records from their bookings. Refuse such a field in Customize, by name. The confirmation lists every record with old and new date; the person's own update right for each; locked by stage or without the right: all or none, naming the record. Same press twice writes once.

## Small
- **Working hours are not always eight.** 08:00 to 17:00 counts 9, lunch included. The form says the hours it found, and offers "hours a day".
- "Days late" and "to spare": say calendar days. C on Mon 9 against Fri 6 is 3 calendar days, 1 working day.
- One plan per record type, but several types on one resource: the order runs over all of them. "Priority 1" of two types is compared as it is; the approver's text says so.
- Moments of equal order end at the record ID: right, the same input gives the same plan. Whole seconds, no clock inside: right.

## Holds as designed
- **A view, not a second calendar:** yes, if bookings count. Nothing is stored; bookings stay the only promise. Put a link to the day's bookings on the page.
- **Twice planned:** one run for all types on a resource, "one piece never more than one person works": right. A person who is two resource records cannot be seen as one; say it in the record.
- **No right, account, tax or setting:** none. The permission to see time stays its own.
- **Nothing moves without a press:** true for slice 1, there is no writer.
- **Bytes and older release:** a third source kind in the strict body and reader 207: right. Compare the digest of a release that has an ordinary timeline too, since the shared schema changes. Rolling back loses nothing stored; after slice 2 the dates written stay as ordinary dates.
- **Your example by hand:** right, B, A, C and the late C.

| Three more rows for the test | Plan |
|---|---|
| two at once on the saw (12 h a day), A 12 h, B 5 h | Mon B 5 + A 6 (one piece takes at most 6), Tue A 6 |
| A fixed on Tue, B free | Mon B 5; Tue A 6, Wed A 6 |
| read on Mon at 13:00, saw works 08:00 to 14:00 | Mon B 1; Tue B 4 + A 2; Wed A 6; Thu A 4 |

## Join
No file in common with HIRE-CORRECT-1 or PRICE-KIND-1 beyond the reader numbers and the form catalogs. After HIRE-CORRECT-1 a booking can also change after the fact; the plan reads live, so nothing is owed.

## Not verified
Nothing was run. The page budget is a claim until measured.
