# PLAN-DATES-1 — A plan that keeps a fixed day, says what decided it, and lets two pieces of work begin together

Status: BUILDING
CI tier: pending full
Branch `packet/PLAN-DATES-1` from `packet/BATCH-272` f55ba1a51. No migration, role, permission, ledger role, account or tax rule. Two trades each: a workshop (Job on a Station) and a repair desk (Repair on a Technician).

## Looked first: what the plan of SHOP-PLAN-1 does today (run on the base)
- "Not before" beside "What it waits for" is **not** ignored in the dates: cutting ends 2 June, welding not before 8 June: 8 June; cutting ends 9 June: 10 June. What is missing is every word: nothing says which of the two decided, nor that 10 June is 2 days later than asked. A fixed date says "does not start on its fixed date", without days.
- "Begin together" cannot be said, and the plan knows hours a day but no time of day, so "both at noon" cannot come out.
- A circle is refused, but the records in it are not named.

## Design
**Words in Customize** (form, assistant and approver alike; the change stays `addWorkPlan`): one more optional choice, **"What it starts together with"**, a second single link from the type to itself. "What it waits for" keeps meaning "starts after". One record may use both, on the same or on different records.
**Stored:** `withRelationId` in the plan's declaration, only when chosen; reader 235 only then. No table, column, query, operation or right.
**The plan** (`planWork`, still one pure function):
1. *Later of two:* as today. New: for work with a typed day (not before, or fixed) AND work before it: which decided, the day asked, calendar days later than asked, and whether hours were free that day.
2. *Together:* all work joined by the new link, over several links too, is one group. It gets one moment (day and time): the first at which each has a free place on its own machine or person, not before any member's own day or the end of what any member waits for. Then each goes on by its own hours. The group takes the turn of whichever member comes first.
3. *Time of day:* the diary already gives the hours; the free stretches of each day now reach the plan. Work already placed that day goes before the group; later work fills what is left. Work after a group member on the same one-at-a-time machine starts behind it.
4. *Who decided:* the member whose day, whose earlier work, whose booking or whose missing free hours set the moment is named.
5. *Never moved:* started work (its partner may begin now: "has already begun"), and a member's own booking. A member that cannot be at the booked moment is planned as soon after as it can, and both say they do not start together.
6. *Circle:* refused with the names of all in it, also over the two links mixed (A starts with B, B waits for A). Two records that each name the other as "together" say one thing twice and are not a circle. A record that names itself is.
**Not planned, with a reason:** what it starts with is outside the plan; its partner cannot be planned; two that start together on a machine that does one thing at a time.
**Doors touched:** `resource-timeline-schema`, `work-plan-binding`, `work-plan`, `work-plan-page`, `work-plan-revision` (offer, draft, approver's sentences), `add-work-plan` (assistant), `work-plan-read` and its SQL, the query gateway's list of links read, `work-plan-form`, `work-plan` (page).
**Refused in Customize:** the same link for both choices: "Choose two different links: one for what it waits for, one for what it starts together with."
**Rights:** the partner is named only to who may read it, else "other work". Closed in the real sign-in with the whole of `addWorkPlan` (`staff-review-kinds.ts`), so `staff_member_closed_part` needs no new row.
**Company B:** without the new link and without a typed day beside a link its plan is the same to the byte. One exception, asked for by point 4: a circle of "waits for" links now names its records everywhere.
**Left out:** money, stock, bookings, moving a plan, proposals; more than one "together" link on a record (chain them); "together" across record types; a time of day for work that is not in a group.
