# SHOP-PLAN-1 — One plan for all the work: day by day, by what each machine or person has left

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/SHOP-PLAN-1` from `packet/BATCH-263` 088454c48. Released from the hold by the owner on 2026-12-23, for this gap only. **Slice 1 only: slice 2 (several machines or people per record, and "Use these dates") is not built.** Critical by path: migration 0272.

## Start
- **Reused:** the resource timeline surface (tab, admission, gateway read under one snapshot); a resource type's booking plan (working hours, days off, how many at once; 0197); the booking diary (`booking_resource_window`, 0110); clocked seconds (0161); the change-kind descriptor.
- **Missing:** nothing worked out when work starts or ends from hours, capacity and order. Searched: main, SCHED-*, SCHEDULER-SHARED, X17, RESOURCE-ALLOCATION, codex/reservation-capacity.
- **Trades:** a workshop (job on a station) and a repair desk (repair on a technician); both are in the tests.

## Claims
1. **One change, `addWorkPlan`,** names the hours needed, the link to the machine or person, what it waits for, earliest, fixed and due date, priority, the date its age counts from, the resource's own hours a day, and which stages mean quoted, agreed, started, done. One live plan per record type. It stores no date and adds no table, right or operation; it adds the page and, where missing, the two booking reads the booking calendar uses, under the rights that exist.
2. **One pure function** (`work-plan.ts`) places the work: started, fixed date, agreed before quoted, priority, due, oldest, name, ID. Whole seconds; the same input gives the same plan.
3. **No hour is given twice.** A day has its working hours, less days off and booked time, times how many at once. One piece of work never takes more than one person works.
4. **Bookings count.** Booked time is taken off; a record's own booking is its fixed time and counts once. A down machine gets no work. Who may not see the bookings, or a diary cut at its limit, gives no plan and a sentence.
5. **Other work** (another company, outside the List's filter, another record type on the same machine) takes its hours and leaves the read as one sum per machine and day: no name, size, number or date. One place decides it: `workPlanPage`.
6. **Hours done** come from the clock under the Time list's own right. Without it the full hours stay and the page says so. A running clock is not taken off, and the page says so.
7. **Never silent:** "Not planned" gives a reason for each: no hours, nothing chosen, down, a circle, waiting for work not in the plan or unplanned, no free time in 366 days. Over 2,000 open records: no plan.
8. **An app without it stays byte for byte the same:** compiled releases of base and branch are equal for one record type (8760107a…) and for a shop with bookings, clock and an ordinary timeline (b262be23…). Reader 207: an older runtime refuses the release.

## Migration 0272
`time_seconds_for_records` decided the reader's right for each record, about 16 ms each: 1,000 records took 16 s. It now decides it once per company. Same signature, grants and answers; its older controls point at the new text.

## Measured
1,000 open jobs in waiting chains on 40 stations: median 0.9 s, slowest 1.0 s (sandbox, 5 reads). The work is one statement per record type; the diary is read 20 machines and 31 days at a time, only as far as the plan reaches. Page 2 shows the same plan as page 1.

## Design read (claude/review-SHOP-PLAN-1): what changed
1 bookings (my reason for leaving them out was wrong), 2 down machines, 3 one sum, 4 set-based read and measurement, 5 hidden is never 0, 6 waiting for a cancelled or archived record, and the small points on breaks, calendar days and priority across types: all built. The reviewer's tables are tests.

## Controls (`test/evidence/SHOP-PLAN-1.expected-red.json`, 13, each red and restored in the sandbox)
shop-plan-day-given-once, -one-place-each, -waits, -booked-counts, -own-booking-once, -other-work-nameless, -other-company-counts, -no-diary-no-plan, -down, -hidden-time-full, -mints-no-right, -one-per-type, -shared-day-once. Re-pointed and run again: time-totals-permission, -delegated-requester, -delegated-company, line-host-time-right.

## Gates
@@GATES@@

## Test it yourself (in Customize; the working hours must exist first)
1. Make **Station** (Name, Hours a day) and **Job** (Name, Hours needed, Due) with stages, a link Station and a link Waits for. Give Job a booking role on Station, and set Station's working days and hours under bookings.
2. **Customize → Add view → Work plan** on Jobs. Choose the link, the hours and what each stage means. Read the draft, approve, go live.
3. Make two stations of 6 and 8 hours and jobs of 12, 5 and 20 hours, the last waiting for the first. **Jobs → Job plan** shows each day, start, end and days late.
4. Book the first station for a morning: the plan moves by those hours.

## Limits and gaps
- **The signed-in Builder of a hosted company does not offer it,** as it does not offer timelines; the Customize screen and the assistant's draft do. No owner journey by clicking was built: the form was filled in with a real browser against the renderer only.
- The machine or person must be bookable with working hours; the form says which is missing.
- A hidden record that is both booked and planned counts twice, so dates may be later, never earlier. One person kept as two records is two persons.
- On a machine that does several things at once, a hidden booking takes all its places that time. Units promised to a class of units are not taken off.
- A machine shared by all companies shows its bookings only to people with the right in every company; others get no plan.
- A stage added later is outside the plan until the plan is changed.
- Not run: a rollback on PostgreSQL (the release before it asks for no reader 207; nothing is stored).

## Decisions
- Records keep no creation time, so "oldest" uses a date field the owner names, else the name.
- Work that waits starts the same day only on the same one-at-a-time machine, otherwise the next day.
- Today counts what is left of its hours, in whole quarters of an hour.
- Days off typed the wrong way round are still days off.
