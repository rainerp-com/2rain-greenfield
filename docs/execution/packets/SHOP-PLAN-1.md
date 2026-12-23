# SHOP-PLAN-1 — One plan for all the work: day by day, by what each machine or person has left

Status: BUILDING (design, ready to read)
CI tier: pending full
Branch `packet/SHOP-PLAN-1` from `packet/BATCH-263` 088454c48. Released from the hold by the owner on 2026-12-23, for this gap only.

## Start
- **Exists, reused:** the resource timeline surface (`calendarResourceRows`, its tab beside the List, admission, gateway read under one snapshot); the booking plan of a resource type (`resourcePlan`: working days and hours, days off, how many at once; 0197); clocked seconds of many records in one call, under the Time list's own permission (`time_seconds_for_records`, 0161); the change-kind descriptor (Customize, drafter, upgrade, review text from one place).
- **Missing:** a timeline draws dates a person typed. Nothing says when work can start or end from hours, capacity and order. Searched: main, SCHED-*, SCHEDULER-SHARED (repeats, not capacity), X17, RESOURCE-ALLOCATION, codex/reservation-capacity (stock).
- **Trades:** a fabricator (saw, welder), a repair shop (bench, technician), a rental yard (wash bay, mechanic).

## Design
1. **One change, `addWorkPlan`,** on a record type with stages and one single link to a resource type. It names: hours needed (number), the clock (the type's own time entries, if it has them), what it waits for (a single link to its own type), earliest date, fixed date, due date, priority (whole number, 1 first), and which stages mean quoted, agreed, started, done. Only hours, the link, and one stage each for agreed or started and for done are required. A stage in no group is left out of the plan, and the text says so. It names the resource's own "hours a day" field where resources of one type differ. One plan per record type in slice 1.
2. **Where it lives.** A third source kind, `plannedWork`, of the timeline surface. No table, column, permission, operation or query. Reader 207: an older runtime refuses the release. A type without the change compiles to the same bytes (digests before and after).
3. **Capacity of a day** = working hours of that weekday (or "hours a day" if smaller) × how many at once; 0 on a day off; today only what is left of today's hours. All read live from the booking plan of the resource type; a type without working hours is refused with the way to set them.
4. **One pure function** (`work-plan.ts`; whole seconds, no clock inside). Order: started, then fixed date; agreed before quoted; priority; due date; oldest; ID. It takes the first in that order whose awaited work is already placed, and gives it, from its first allowed day, what each day has left. One piece of work never takes more in a day than one person or machine works. Work that waits starts the same day only on the same resource that does one thing at a time; otherwise the next day.
5. **Never silent.** No hours, no resource, a circle of waiting, waiting for work without a date, or no room within 366 days: listed under "Not planned" with the reason. Hours used up but not done, a fixed day that is past or full: planned as soon as possible, and marked. Over 2,000 open records: no plan and a sentence, never part of one.
6. **Who sees what.** The page asks the same reads as a timeline (list, record, resource) in the working company. Every open record of the type on that resource takes its hours; what the person may not read (another company on a shared machine, outside the List's filter) shows only as "Other work" and hours, as a booking diary already does. Other record types planned on the same resource type are placed in the same run, also as "Other work", so no hour is given twice.
7. **Clocked hours need the Time list's permission.** Without it nothing is subtracted (the full hours stay planned) and the page says so. No new right.
8. **The page:** per machine or person, each day with its work and hours of the day's total; a list with start, end, hours left, waits for, due, days late or to spare; "Leave out quoted work".
9. **Slice 2:** several resources per record; "Use these dates" through the ordinary update, bound to the digest of the shown plan, all or none.

## Own example, by hand (before the code)
Monday 2 to Friday 6 November 2026, working days Mon to Fri. Saw 6 h a day, welder 8 h a day. All agreed, nothing clocked, plan read before work starts on Monday.
- **A** 12 h on the saw. **B** 5 h on the saw, due Friday 6. **C** 20 h on the welder, waits for A.
- Order: B (has a due date), A, C. Saw: Mon B 5 + A 1; Tue A 6; Wed A 5. Welder: C starts the day after A: Thu 8, Fri 8, Mon 9 Nov 4.
- B Mon to Mon, 4 days to spare. A Mon to Wed. C Thu 5 to Mon 9.
- C due Friday 6: order B, C, A by due date and age, but C must wait, so the plan is the same and C is 3 days late.

## Questions for the reader (building goes on with the answer given)
- Bookings already made on a resource are **not** subtracted in slice 1: the runtime may not read them without a new grant. The page and the approver's text say so.
- Two people with different rights to clocked time can see different dates; each page says when hours done are not subtracted.
