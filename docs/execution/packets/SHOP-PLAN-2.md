# SHOP-PLAN-2 — Several machines and people at once, wait or stretch, and "Use these dates"

Status: BUILDING
CI tier: pending full
Branch `packet/SHOP-PLAN-2` from `packet/BATCH-276` 0b441ccf4. Second slice of SHOP-PLAN-1. No question for the owner so far: no role, permission, ledger role, account, tax rule or migration. Two trades: a fabrication shop (booth, two welders, a helper) and a repair shop (a technician and one of two bays).

## There already, reused as it is
`planWork` and its order (agreed before quoted, priority, due, oldest); `workLinks` (waits, begins together, circles); `planAroundDiary`, `dayRoom` (working hours, days off, bookings); `readWorkPlan` under one snapshot; `workPlanPage`, the one place that decides what leaves the read; change kind `addWorkPlan`, its form and the assistant's draft; the ordinary Edit of a record with its own right; `FollowHost` and `pressed` of RECORD-FOLLOWS; the change documents and receipts every write leaves.

## New
**The change `addWorkPlan` gets optional parts; without them a design keeps its bytes and its reader (207/236):**
1. `also`, up to five more places: a link to a machine or person, the field with its hours (empty: as long as the work), and "any of": a yes/no or a choice on that machine or person. `anyOf` says the same for the first place.
2. `whole`: this kind of work waits for a shift that holds it uncut: all of it, or only where a yes/no or a choice of the record says so. Else it is stretched, as today.
3. `startFieldId`, `endFieldId`: the dates "Use these dates" writes.
**Rule of a place:** a name a person chose stays. Nobody chosen and "any of" set: the plan chooses, where the hours of the place are filled in; else the place is not needed. Nobody chosen and no "any of": not needed. The approver reads this.
**A second planner,** `planWorkAtTimes` (pure, no clock), used only where a plan of the same machines or people names 1 or 2. It gives every piece of work real times. Work goes on only while all it still needs are free together; a place whose hours are used is free again. It starts at the first moment at which everybody can; people are matched to places, so one who can do two things is not wasted; the earliest end wins, then name and ID. A count of steps ends it with a reason, never a clock.
**Each type of machine or person keeps its own hours, days off and diary.** All plans that share any of them are placed together, so nobody is planned twice; what the reader may not read is "Other work".
**"Use these dates":** ticks on the plan; a page with old and new dates, what stays and why, the due dates it misses, and what follows; one yes writes all or none through the ordinary Edit, under the person's own right, and what follows comes with it (`invokeAll`, new in the operation gateway). The plan is worked out again at the yes: another date than shown writes nothing.
**Typed by hand:** the last change of the field is looked up. Its request key is made of the record and its revision by this press alone, so a date counts as the plan's own only if this press wrote it last. An empty date is written too. Everything else stays and is named.
**On the plan:** a written date that no longer fits is named with the planned one; "due Friday, planned Tuesday".

## Doors and functions that change
`plannedWork` source schema, `workPlanProblem`, `workPlanFields`, `timelineReader` (a new page reader), `planAroundDiary`/`placeWork`/`workPlanPage`, `readWorkPlan`, the timeline check of the query gateway (reads of every named type), `draftWorkPlan`, `workPlanSentences`, `workPlanForm`, `workPlanSlots`. New: `planWorkAtTimes`, `SemanticOperationGateway.invokeAll`, `workPlanDates` (provider), a page beside the plan.

## Refused in Customize
A date to write that the plan itself reads, that is due, or that a booking or a price rule reads; one link twice; "any of" on a further place without its hours field; a machine or person without working hours or bookings that can be read.

## Closed, and where it meets others
The real sign-in: `addWorkPlan` waits whole for its own review (`staff-review-kinds.ts`), so `staff_member_closed_part` needs no row. **CLOCKS-1** changes what a sum of hours says while a clock runs: this plan reads finished hours by itself (`time_seconds_for_records`) and is not touched by it; the join decides whether the plan follows.
