# SHOP-PLAN-2 — Several machines and people at once, wait or stretch, and "Use these dates"

Status: BUILDING
CI tier: pending full
Branch `packet/SHOP-PLAN-2` from `packet/BATCH-276` 0b441ccf4. Second slice of SHOP-PLAN-1. Critical by content: bookings, rights. No migration, role, permission, ledger role, account or tax rule; no STOP, no question for the owner. Page reader 248 (provisional), PostgreSQL shard 675 (provisional). Two trades: a fabrication shop (a booth, two welders, a helper) and a repair shop (a technician and one of its lifts).

## Reused
`planWork` with its order, links and words; `planAroundDiary`, `dayRoom`; `readWorkPlan` under one snapshot; `workPlanPage`, the one place that decides what leaves the read; the change `addWorkPlan`; the ordinary Edit; `FollowHost` and `pressed` of RECORD-FOLLOWS; the change documents and receipts every write leaves.

## What a person sees
1. **Customize, Work plan:** up to five times "It also needs, at the same time": which machine or person, for how many hours from the start, and "Nobody chosen: the plan chooses one of …" (a yes/no or a choice on that machine or person, such as "Can weld: yes"). The same choice for the first machine. "Work that does not fit before the end of a shift": goes on over it, waits, or waits where a yes/no or choice of the record says so. Whose hours the clock adds up. The two dates "Use these dates" writes.
2. **The plan:** start and end with their time of day, who does it, "chosen by the plan", for whom it waited, "Due Fri …, planned Tue …", and a list "Written dates that no longer fit".
3. **Use these dates:** ticks, then old and new dates, what stays and why, missed due dates and what follows; one yes writes all of it or none.

## Rules
- **At once:** work starts at the first moment at which all it needs are free, goes on only while all it still needs are free, and none of them is planned elsewhere meanwhile. One whose hours are used is free again.
- **Chosen by the plan:** a chosen name stays. People are matched to places, so one who can do two things is not wasted; then the earliest end, then name, then ID. Nothing chosen by the plan is saved: a sick person or a machine that is down shows at the next reading.
- **Nobody chosen:** a further place is needed only where its hours are filled in and the plan may choose. Hours filled in where it may not: a mark says that nobody is chosen.
- **Wait:** uncut from start to end, also round a booking. What fits into no shift is not planned, and says so.
- **Each kind keeps its own hours, days off and bookings.** All plans that share a machine or person are placed together. Kinds that only another plan names count and are never shown.
- **A booking stands,** and whom agreed work needs then is held for it before anything is placed. One who is not free then is named.
- **Typed by hand:** the last change of the field is looked up in the history. A write of this button has a request key made of the record and its revision, so a date is the plan's own only if this button wrote it last and nothing changed it since, not even back to the same day. Empty dates are written; dates set by an import or another rule stay like typed ones. A due date is never written.
- **The yes** is bound to the dates read, their revisions and the sentences of what follows. Anything else: nothing is written and the page shows what stands now.

## Doors and functions
Schema `plannedWork` (`anyOf`, `also`, `clockedBy`, `whole`, `startFieldId`, `endFieldId`), `workPlanProblem`, `workPlanFields`, `timelineReader`; new `timedPlacer` (`work-plan-times.ts`), used only where a plan names several places, a choice or uncut work; `readWorkPlan`; the query gateway asks the right to read every kind of machine and person; new `invokeAll` (gateway, routed by release) and `pressAllWithFollowers`; new `workPlanDates`; `useWorkPlanDates` (page).
**Refused in Customize:** one link twice; a choice without its hours field; a kind without working hours or readable bookings; a date the plan reads itself, or that a booking, a billing rule or a follow rule uses.

## Measured
200 pieces of work, each with two welders of ten and some with a helper: through the database median 282 and 343 ms (5 reads each); the arithmetic alone 30 ms. 2,000 pieces with 60 people: 1.2 s of arithmetic. A count of steps ends it (120 million, some 3 s) with "too many machines and people to choose from"; it reads no clock, so the same input gives the same answer.

## Company B
A shop with SHOP-PLAN-1's plan, and one with "starts together": the authored design, its compiled size and the approver's sentences are the same as on the base. The planner of before is untouched for them; over 200 made-up shops the new one gives plain work the same days. Customer B's pinned texts moved in one place, the offer of a work plan (`says`, `written`): both texts compared, the pin taken again.

## Controls (`test/evidence/SHOP-PLAN-2.expected-red.json`, 5)
`sp2-crew-held`, `sp2-booking-holds-crew`, `sp2-further-booking-once` (bookings); `sp2-people-need-their-right`, `sp2-elsewhere-unnamed` (permissions). All red for the declared reason and restored.
**Three older ones point at the new text,** red and restored: `shop-plan-booked-elsewhere`, `shop-plan-far-booking`, `shop-plan-nameless-said`. None deleted. The other older entries of the changed files still find their text once (validate: 7,967); they were not run again.
Hidden work of another company, "all or none", a typed date and two people at once are ordinary tests in `shop-several`.

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
@@GATES@@

## Test it yourself
1. Customize: a type Person (Name, "Can weld" yes/no) with working hours under bookings. On Job three links to it (Welder one, Welder two, Helper), "Welder hours", "Helper hours", "In one go", "Planned start", "Planned end".
2. Work plan of Job: the two welders with "Welder hours" and "Can weld: yes", the helper with "Helper hours", waits where "In one go: yes", and the two dates. Approve, go live.
3. A job on the booth with 2 welder hours: the plan names two who can weld. Choose one by name: that name stays. Set a person to Away: the next reading has another.
4. Tick jobs, "Use these dates", read, write. Type another start by hand and press again: it stays, and the page says so.

## Limits
- Several pieces that start together (link "Starts with") and choose from the same few people may start later than the very first moment, never twice with one person.
- Work booked and then not plannable (what it waits for has no plan) still holds whom it needs at that time.
- "Hours needed" is the time of the first machine; people beside it have their own hours. Without a choice under "whose hours", clocked hours count as one after the other.
- A record in a stage closed for editing has no tick; Customize names those stages.
- One press writes 50 pieces of work at most. Working hours past midnight still cannot be declared.
- Closed in the real sign-in: `addWorkPlan` waits whole for its own review, so `staff_member_closed_part` needs no row; the page's button is wired in the local app only.

## Where it meets others
**CLOCKS-1** changes what a sum of hours says while a clock runs. This plan asks `time_seconds_for_records` itself and still takes no running clock off; it says so. If the join wants the plan to follow, it is that one read in `readWorkPlan`. The page reader (248) and the shard are given at the join.

## Filed
- Customer B's assistant text for a work plan grew by the new choices.
- The page is worked out afresh at each press: a plan that takes 0.3 s is read twice for one "Use these dates".
