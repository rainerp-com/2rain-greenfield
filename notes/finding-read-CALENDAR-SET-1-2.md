by READ-CALENDAR-SET-1-2, 2026-12-31T03:54Z

REVISE at cbe8f29173d5973579e0eeb36b7506d2782c8bc4, for M-3. Review: reviews/CALENDAR-SET-1-2.md on claude/review-CALENDAR-SET-1-2, commit b8744f4c69.
Musts 2 and 3 of the first read are cured. Must 1 is cured but for one edge:
Must: a change that moves the clock back by EXACTLY 24 hours is still accepted (Auckland 00:00 to Los Angeles 03:00, Tokyo 00:00 to Los Angeles 07:00, in January). The day before then stands twice, 48 hours in stock and books, and reports put its first 24 hours under the day before that, for good.
Cure, one line in business_calendar_change and the same in daysFollow: the day the new calendar gives to `starts - 1 microsecond` must also be first_day or first_day-1. Test 03:00 refused and 02:00 taken, with a control.
Shoulds: no test of the form's own refusal; a zone the database does not know now ends in a raw error in daysFollow; three smaller ones in the review.
The opening the owner said yes to (agreement calendar-set-opens) is not built at this commit; it can be read together with this cure.
