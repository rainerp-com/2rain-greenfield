# SHOP-PLAN-3 — Work that waits for several others, for time to pass, and for a place to stand

Status: BUILDING
CI tier: pull request
Branch `packet/SHOP-PLAN-3` from `packet/BATCH-296` b20d36da9. Third part of the work plan; charter `SHOP-PLAN-3-charter.md` on `claude/lane-briefs`, its design read done and settled there. Critical by content: bookings, rights, one migration.

## Before the code
- **Which blocks make this, and can a company build it without us?** The work plan block (`addWorkPlan`), widened. Yes: each choice is set and taken off in Customize on any type that can have a work plan. No new block, page, record type or private wire.
- **Reused:** `planWork` with its order, circles and words; `timedPlacer`; `planAroundDiary` and the booking diary; `workPlanPage`, which alone decides what a reader is told; the line table and the link every company has; the change documents for the moment work was done.
- **New:** (1) on the plan: a list of what work waits for (`afterRows`), what it goes into (`intoRelationId`); (2) hours that must pass, hours within which what follows must start, and the field that says from when (`passing`); (3) on each machine or place: whether the work stands there afterwards, how long, on how many places (`stands`). One reader rung for plans that hold any of them.
- **Files:** `work-plan*`, `resource-timeline*`, `link-set-dependents`, `reader-rungs` (canonical-model); `work-plan-read`, `readWorkPlan` (postgres-provider); the plan part of the query gateway; `work-plan-revision` and `add-work-plan` (customization); `work-plan*` (web); `staff-review-kinds` and one migration for the closed parts; tests.
- **Not built:** moving earlier work so that the next is not too late; waiting for another type of record or for goods; places by square metre; what stands until the next step fetches it.
- **No login, no way outward, nothing that acts with nobody watching:** the plan is worked out when somebody opens it.
