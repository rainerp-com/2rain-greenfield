# CALENDAR-SET-1: a business sets its time zone and the start of its day

Status: BUILDING
CI tier: pull request
Branch `packet/CALENDAR-SET-1` from `packet/BATCH-296` a9c5e3fc58. Critical: the days of money and stock, rights, one migration (0447, provisional).

**What was missing.** 0073 keeps the calendar in versions, each from a day on. Only the program that sets up a database could write one, and it wrote one fixed city for everybody. Bookings, days off, reports and typed times read a frozen copy of that first version, so a second one was refused.

## For the owner: everything new, checked against the picture of the database
No new login, role, right or tick. One table that no login reaches; four functions the pages' login may call; one inner function.

| New | What it is |
|---|---|
| Table `business_calendar_changes` | Who set which calendar, from which day. Never changed, never deleted. |
| `business_calendar_of`, `business_calendar_spans` | The pages ask which calendar holds at a moment, and which ones a company had. The second only for who may read that company's calendar. |
| `business_calendar_standing`, `business_calendar_change` | What holds now and what waits; setting it. **Only for an owner of the business**, by hand: never for an AI, an automation or a company's own code. |
| `tenant_calendar_at` (inner) | The calendar of the whole business at a moment. |
| Said anew, 11 functions | Bookings, days off, the day a rental stopped: each reads the calendar of its own moment, no longer the frozen copy. The one writer takes a second version for a whole business. |

**Stays closed in the real sign-in:** the button. It is an act of an engine (`engineAction`), which nobody can place there until that is opened. Opening it is the owner's yes.

## RULE ZERO
No page and no list of ours. One act of the catalogue, `setCalendar`, which a company puts behind a button of its own on the page of its company, words and moves and takes off, as "Add an AI limit". It knows no page, trade or record type.

## What it does
- An owner chooses a zone, the hour the day begins (midnight to noon) and a day: from the next one that has not begun to 92 days ahead. It holds for all companies of the business.
- **What is dated keeps its day.** A change begins at the start of a day that is still to come, never in the last ten minutes before it. A later change goes on top of the last one.
- **A moment is told as the day it was then,** everywhere: `day-spans.ts` is the one place that chooses the zone by the moment, for conditions, reports, lists over records and stock, approvals, deadlines, "who owes us", missing bills and the day a step copies. Without it they would have put old moments on another day than the books. A unit test refuses a new place that does it by itself. Where a business never changed, each statement stays as it was, letter for letter.
- A booking keeps the zone it was made in, also when it is moved later.
- Refused, in words: somebody set it since; the same as now; a company with a calendar of its own; a business with a second place to work in (a trial beside the real one), for both share one calendar.
- The review names each price rule that counts its days in another zone. A rule's zone is its own and is changed in Customize.

## Changed on purpose
The test and the control "a tenant default keeps one version while its mirror exists" held a rule that this piece ends: its reason was the readers of the frozen copy, and none is left but the provisioning, which compares itself with it (the migration refuses to run otherwise). The test now says that a later version is taken and that the copy and today's day stay.

## Decisions
- For the whole business, not for one company: stock and bookings know no company's calendar, so one alone would part its stock from its books.
- A booking for next month made today is made in today's zone, as sets of bookings do already.
- What is armed for a moment (the next run of something that repeats) comes at that moment; the one after goes by the new calendar.

## Not built
The first month of the book year and the first weekday (stored, no way to set them); a calendar for one company; the zone of a price rule following the business. The local demo's assistant is told the fixed zone at its start, not the one set later.

## Checked in the lane (no run on GitHub)
GATES_HERE

## Test it yourself
1. In the demo as owner: Customize, buttons, the page of a company, "Set the time zone and the start of the day". Publish.
2. On the company's page press it: it shows what holds now. Choose another zone, 04:00 and a day next week. Read the review, say yes.
3. Press it again: the change stands there with its day, and a new one can only begin later.
4. As a person who is no owner: the button is not there.
