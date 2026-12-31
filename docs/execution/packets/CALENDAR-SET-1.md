# CALENDAR-SET-1: a business sets its time zone and the start of its day

Status: BUILT
CI tier: pull request
Branch `packet/CALENDAR-SET-1` from `packet/BATCH-296` a9c5e3fc58. Critical: the days of money and stock, rights, one migration (0472, provisional).

**What was missing.** 0073 keeps the calendar in versions, each from a day on. Only the program that sets up a database could write one, and it wrote one fixed city for everybody. Bookings, days off, reports and typed times read a frozen copy of that first version, so a second one was refused.

## For the owner: everything new, checked against the picture of the database
No new login, role, right or tick. One table that no login reaches; four functions the pages' login may call; three inner functions.

| New | What it is |
|---|---|
| Table `business_calendar_changes` | Who set which calendar, from which day. Never changed, never deleted. |
| `business_calendar_of`, `business_calendar_spans` | The pages ask which calendar holds at a moment, and which ones a company had. The second only for who may read that company's calendar. |
| `business_calendar_standing`, `business_calendar_change` | What holds now and what waits; setting it. **Only for an owner of the business**, by hand: never for an AI, an automation or a company's own code. |
| `tenant_calendar_at`, `calendar_spans` (inner) | The calendar of the whole business at a moment; the ones there were, one after the other. |
| Said anew, 13 functions | Bookings, days off, the day a rental stopped: each reads the calendar of its own moment, no longer the frozen copy. The one writer takes a second version for a whole business. |

**Opens in the real sign-in, by the owner's yes of 31 December 2026** (board, `agreement-calendar-set-opens`): this one act, only for an owner of the business. The installer types `staff open-kinds --ruling "<that yes>" setCalendar` for a customer; nothing opens by a release or a migration. The signed-in owner then finds the button on the Customize page, and a second person approves it; where nobody else can approve, the owner does, as with every change. Every other act that waits for `engineAction` stays closed, also in the same set and also where every other button is open. One more inner function holds that in the database (`staff_act_opened`; `staff_member_opened` asks it).

## RULE ZERO
No page and no list of ours. One act of the catalogue, `setCalendar`, which a company puts behind a button of its own on the page of its company, words and moves and takes off, as "Add an AI limit". It knows no page, trade or record type.

## What it does
- An owner chooses a zone, the hour the day begins (midnight to noon) and a day: from the next one that has not begun to 92 days ahead. It holds for all companies of the business.
- **Days follow each other.** A zone and an hour that together move the clock by a whole day (Los Angeles 04:00 to Auckland 00:00) would leave a day out, or bring one back. It is refused before the yes and by the database, and the sentence says how: the zone first, the hour from a later day on.
- **What is dated keeps its day.** A change begins at the start of a day that is still to come, never in the last ten minutes before it. A later change goes on top of the last one.
- **A moment is told as the day it was then,** everywhere: `day-spans.ts` is the one place that chooses the zone by the moment, for conditions, reports, lists over records and stock, approvals, deadlines, "who owes us", missing bills, the day a step copies, what a company's own program is given and the day a closed period names. Without it they would have put old moments on another day than the books. A unit test refuses a new place that does it by itself, in SQL or in JavaScript. Where a business never changed, each statement stays as it was, letter for letter.
- A booking keeps the zone it was made in, also when it is moved later. The new hours are typed and told in the zone of now (BATCH-303; before, they were read in the old zone).
- Refused, in words: somebody set it since; the same as now; a company with a calendar of its own; a business with a second place to work in (a trial beside the real one), for both share one calendar.
- The review names each price rule that counts its days in another zone. A rule's zone is its own and is changed in Customize.

## Changed on purpose
The test and the control "a tenant default keeps one version while its mirror exists" held a rule that this piece ends: its reason was the readers of the frozen copy, and none is left but the provisioning, which compares itself with it (the migration refuses to run otherwise). The test now says that a later version is taken and that the copy and today's day stay.

## Decisions
- For the whole business, not for one company: stock and bookings know no company's calendar, so one alone would part its stock from its books.
- A booking for next month made today is made in today's zone, as sets of bookings do already.
- What is armed for a moment (the next run of something that repeats) comes at that moment; the one after goes by the new calendar.

## Not built
The calendar page and the booking window draw a whole range in the zone of now, days before a change too; they name the zone. The first month of the book year and the first weekday (stored, no way to set them); a calendar for one company; the zone of a price rule following the business. The local demo's assistant is told the fixed zone at its start, not the one set later.

## The read
`claude/review-CALENDAR-SET-1-1` at ae6985a101: REVISE, three musts, all cured after it: the whole day; `copy-day.ts` asked a stricter right than before (a person of the demo or an AI employee was stopped); `company-query-read.ts` made a day with the zone of now. Should 1 (`asOf`) and 3 (said above) are in; should 2 waits for the first calendar of one company.
`claude/review-CALENDAR-SET-1-2` at cbe8f29173: REVISE, one must: a change back by exactly a whole day let one day stand twice. The moment just before the change is asked too now, in the form and in the database. Its shoulds 1, 2, 4 and 5 are in; of 3, `asOf` and a company's program are right by reading and have no test of their own.

`claude/review-CALENDAR-SET-1-3` at 8dc503474a: ACCEPT, four shoulds. 1, 2 and 4 are in, in tests and in this record alone. 3 is left, for whoever opens the next act: "Your review requests" can fail to say that a waiting button was closed again; the worker and the database refuse it.

## Checked in the lane (no run on GitHub)
- Both type checks, eslint and prettier on what changed, document names, `regen-shared`, shards packed, `check-expected-red.sh` (9,399 entries). The picture of the database is made anew.
- **PostgreSQL, green:** `calendar-set-button`, `calendar-set-days` (six changes of the calendar, east, west, over the date line and of the hour; each ten minutes of 23 days: stock, books, bookings, a condition and a page name one day), `business-calendar`, its reader, grants, migrations, trust-substrate, inventory-storage, engine-grants, booking-commitments, booking-times, booking-availability, booking-class-reservation, kind-count, has-now, dispatch-exact-set, rent-stops (moments, money, stock), open-accounts, report-days, both report providers, source-lists, source-list-clicks, engine-figures, condition-words, view-conditions, approval-steps, no-bill-yet (two), row-rule-lists, batch-274-units-due, billing-exchange, date-time-field-appointment-form, ai-limits-button, lost-unit, ai-five-together, bulk-rest, own-pages-speed, report-read-only, report-reader-bounds.
- **Unit and architecture, green:** `day-spans` (new), step-buttons, step-catalog, design-writes, engine-buttons-stored, rows-pages-replay, refusal words (both), reachability, tenant list, general blocks, live targets of the controls, and seven more.
- **After the cures of the read, green:** both type checks, the two files of this piece, `day-spans`, refusal words, live targets, `bill-first-*` but one, company-query (two), period-lock-commands, lost-says-locks, view-conditions, source-lists; control `calendar-set-days-follow` red and restored. After the second read and with the opening: `staff-calendar-set` (new: opened by its own name, an owner presses it in the real sign-in, no other act beside it), staff-open-kinds, calendar-set-button, calendar-set-days, application-grants, company-query-own, bill-first-beside, closed-parts-in-sets, unit staff-review-kinds and staff-customize, both type checks; controls `calendar-set-days-follow`, `-no-day-twice`, `-opens-no-other-act`, `-opens-nothing-beside`, `-moment-of-its-day` and the older `kinds-worker-wall` and `sets-one-closed-member`, each red and restored.
- **Controls:** seven before that, each red for its own reason and restored; two of 0073 run again (`calendar-mirror-frozen`, `calendar-future-day-future`). The others of 0073 were not: their text did not move.
- **Red and not from here:** `standing-authority` 12 and 13 name functions and columns of batch 296 alone, as `finding-new-functions-and-robots` says. `bill-first-clicks` looks for the button of the books start on the page of a new signed-in company; red the same way at a9c5e3fc58, run there.
- **Speed:** `own-pages-speed` was red once: a report asked two questions more. It learns of earlier calendars with its horizon now, and the count of the test stands as it was. "Who owes us" and a list of late steps ask one thing more each time they are read.
- **On an older tree of the lane:** `lost-unit`, `rent-stops-*`, `kind-count`, `booking-*`, `has-now`, open-accounts, the lists and conditions ran before the last change, which touches reports alone. After it: what is named of reports, source-lists, grants, migrations, the two of this piece, both type checks.
- **Not run:** the whole suites; GitHub answers them.

## Test it yourself
1. In the demo as owner: Customize, buttons, the page of a company, "Set the time zone and the start of the day". Publish.
2. On the company's page press it: it shows what holds now. Choose another zone, 04:00 and a day next week. Read the review, say yes.
3. Press it again: the change stands there with its day, and a new one can only begin later.
4. As a person who is no owner: the button is not there.
