FIX LANE RESOURCE-ALLOCATION-1. Continue branch packet/RESOURCE-ALLOCATION-1 from its current tip (git fetch origin; git switch packet/RESOURCE-ALLOCATION-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L28.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS. (1) The working calendar, days off and capacity are read from the resource's current plan at booking time, for every booking path (roles added after the plan, class placement), never only from the booking row's own Hold. (2) The approval preview must say in plain sentences the hours, days off, 'up to N at once', and the Overbook action and permission a change creates. (3) Overbook is an explicit-only permission: a role with all permissions does NOT hold it until it is granted by name (same rule as stock setup). (4) Find-first-available is required by the brief and must be built, not deferred. (5) Replace the 'every writer' test with one that drives each real writer; add the two-session last-place test; a malformed day-off record refuses with a readable message.

===== REVIEW =====
VERDICT: REVISE a1a8747ee2383daca977d19ba45a0305d1470c15

Re-review of origin/packet/RESOURCE-ALLOCATION-1 at a1a8747ee2383daca977d19ba45a0305d1470c15 (earlier review: ec193a1bc626f7fee5fb1efda141fbaf6a861819; diff read: ec193a1bc..a1a8747ee, 4 commits, the top one docs-only). Read-only: no test, pnpm, checkout or commit was run, so every "passes" below is the lane's claim, not mine. You (the fix lane) have not seen this review: do each item in order, with a test and an expected-red control per silent defect, and do not weaken any existing test, control or limit.

Framing check: defect 2 was found because the template lists "bypass the Customize draft-preview-independent-approval path"; defect 1 came from reading where the plan is read from, not from the listed harms.

Reachability (one line): an owner CAN reach this from Customize today — the give-back box on "When can X be booked", the new "When is X available?" form (`apps/web/src/customize-screen.ts` `resourcePlanForms`) and the AI drafter (`draftResourceBlock`) all go through draft -> preview -> approval; it is not an engine waiting for wiring. Find-first-available is not built at all.

## Earlier review: item by item (code read at the tip)

1. Guard on one writer only — FIXED. The check now sits at the end of `assertRecordStateMove` (`packages/postgres-provider/src/record-state-move.ts:147-150`, `requireBookingsReleased` :160-194) and all eight call sites reach it (interpreter :7831 after its UPDATE; document-stock :389, line-stock-draft :153, fulfillment-lifecycle :710, purchasing-order-lifecycle :173, open-item :1129, settlement :1621/:1679). Archive is refused for any live booking by `require_record_archivable`, called unconditionally at `module-runtime-interpreter.ts:5353`. The PROOF is weaker than the record says: see Controls.
2. Race / isolation — FIXED. `booking_release_due` raises `booking.releaseNeedsReadCommitted` outside READ COMMITTED (0184); Hold-versus-Cancel race test in both orders and a REPEATABLE READ test exist.
3. Rows already outside the states — FIXED by wording (`booking-states.ts:483`, `:501`); the check is by target state so moving back in is allowed.
- Architecture gate: the 0088 exclusion is re-created by name in 0185 and three controls are retargeted; `CLASSIFIED` 1230 -> 1238 and two names left `PINNED_UNCLASSIFIED`. Not run by me.
- Grant wording: FIXED, and note the grant GREW: `booking_release_due` is now granted to `north_star_runtime` AND `north_star_module_runtime` (0184:61). Lines are correct (REVOKE FROM PUBLIC, SECURITY DEFINER, `search_path = pg_catalog, pg_temp`, tenant/environment from trusted settings).
- Release box alone, all due roles in the refusal (`slotIds`): done. Class role: listed as follow-up.

## Silent defects

### 1. (medium) The calendar and days off are skipped for any booking whose own Hold does not carry the plan
`db/migrations/0185_booking_resource_plan.sql:63` reads the plan from the ROW (`NEW.binding->'resourcePlan'`), and Customize stamps the plan only on the unit Holds that exist when the plan patch is replayed (`packages/customization/src/booking-rules.ts` `applyResourcePlan`, patches replay in order in `apply.ts`). `packages/customization/src/booking-slot.ts` never mentions `resourcePlan`, and `bookingDeclarationProblem` (`packages/canonical-model/src/booking.ts:581-590`) only requires Holds that HAVE a plan to agree with each other. A row without a plan takes the `plan IS NULL` branch (0185:74-79): no calendar, no day-off check.

Failing scenarios:
- Owner sets Technician to Mon-Fri 08:00-17:00 with days off in Time off, approves, activates. Later adds a Technician role to another record type (Inspection), or a second Technician role on Work order. That role's Hold has no plan: Sam is booked on his day off, or at 03:00 Sunday, with no refusal and no warning.
- A planned named resource that is also a member of a reservable class: class placement rows carry the class binding (0131:272-275, :354-357), so placement ignores the calendar and days off.
- A booking held before the plan went live keeps no plan: its later Change hours is not checked.

Fix expected (say which in the record): enforce by RESOURCE, not by row — in `booking_guard_plan` resolve the plan from the active release for `d.entity_id` (any active unit Hold of that resource type carrying `resourcePlan`) and apply calendar/days off to every planned (`hold`,`confirmed`) unit row of that resource, whatever binding made it; OR refuse at compile and at apply: when any active unit Hold of a resource type carries a plan, every active unit Hold of that type carries the same plan (stamp it in `declareBookingSlot`), and a plan on a type that is a class member is refused with a plain sentence. Add a PostgreSQL test (role added after the plan; booking on a day off through it) and a control.

### 2. (medium) The approver is told nothing about a plan
`packages/customization/src/render.ts` is not in the diff and has no sentence for `resourcePlan` or `overbook` (its `bookingRules` block, ~:679-730, reads only `resourceBlocks`, `memberBlocks`, `resourceEligibility`). A plan-only change — working hours, days off, "up to N at once" (which lifts the one-at-a-time exclusion for that resource), a minted "Overbook <role>" action and a new permission — reaches the independent approver without one sentence describing it; removing a plan is equally unexplained.

Failing scenario: a drafter (person or AI) declares capacity from a field whose value is 50 on Vehicle with overbooking; the approver's preview shows no line about overlapping bookings or the new permission, approves, and Vehicle is now double-bookable.

Fix expected: change sentences for plan added / changed / removed, in plain words: the hours and days, which record type holds days off, "up to the number in <field> at once (blank means one)", "adds the action Overbook <role> under its own permission; roles with every permission hold it at once, no other role does", and that bookings made before the plan keep their old terms. Unit test on the sentences for each plan part and for retire; the form's review page must show them.

### 3. (low) Nothing tests two sessions taking the last place
Plan rows leave the exclusion constraint (0185:27-29); the only guard left is the count in the trigger under the diary row lock taken by `booking_apply` / `booking_apply_kit` (`booking_lock_diaries`, FOR UPDATE). I found every writer I read holding it, but the fix brief asked for "two sessions booking the same resource and range" and that test does not exist (the race test is Hold versus Cancel). Add it for a capacity-1 plan row and for the last place of capacity 2 (exactly one wins), with a control that breaks the count.

### 4. (low) One bad day-off record breaks booking for the whole resource type, with an opaque error
0185:98-103 builds `tstzrange(from, to+1 day)` for day-off rows; a row whose To is two or more days before From raises a range error (not a `booking.*` refusal), and the row filter order is the planner's, so another resource's bad row can raise too. Fix: order the bounds (`least`/`greatest`) or skip such rows, and test it.

## Announce-themselves issues (one line each)

- Find-first-available is NOT built (record lists it as a follow-up); the fix brief required it. Build it or get an owner ruling.
- Capacity above one stops at hand-over: `booking_open_unit` (0059:142) and `booking_check_remaining` (0059:610) still hard-code one, so a capacity-N resource cannot have two bookings In use; say so or lift it.
- `booking_availability` is unchanged: availability and pickers ignore the calendar, days off and capacity (a free-looking slot is refused on Hold; a capacity-2 resource looks taken after one booking).
- `booking.outsideWorkingCalendar`, `booking.resourceTimeOff`, `booking.invalidResourcePlan` have no plain sentence outside the migration.
- A part-day calendar refuses every allocation that crosses a closing time (0185:44-46), so no multi-day booking of a planned resource; occupied time includes buffers. State it on the form or decide otherwise.
- The form cannot add a plan to a resource that already has a status block (retire and re-declare; the form's declare sends no status), and its Retire removes the status block together with the plan.
- `booking-set.ts:593-596` strips `resourceBlocks`/`resourceEligibility` from set roots but not `resourcePlan`; a set over a planned resource will be refused at compile — strip it or say so.
- Record-claim head is cf8686ded, tip is a1a8747ee (the commit on top is docs-only).
- Migration numbers 0184/0185 and operation reader rungs 127/128 are the packet's claims; renumbered at integration.

## Controls

- `allocation-release-every-writer`: the mutation is genuine, but the test does not run any real writer. It calls `assertRecordStateMove` seven times with one synthetic definition under seven labels, on the ADMIN pool. It proves neither the `north_star_module_runtime` grant, nor each writer's isolation level, nor that each writer holds the row lock. Drive at least one real capability writer (stock or posting) and archive end to end through the runtime.
- `allocation-release-race`: removes the whole check, so it duplicates `allocation-released-before-cancel`; it does not certify ordering.
- `allocation-released-before-cancel`, `allocation-release-read-committed`, `allocation-outside-working-calendar`, `allocation-day-off`, `allocation-capacity-n`, `allocation-overbook-only-by-its-action`, `allocation-overlap-capacity-one` (now on the 0185 constraint this packet wrote): genuine by reading.
- `allocation-other-company-resource`: still certifies a pre-existing protection only.
- Missing: working DAYS (only hours are mutated); "an ordinary row never overlaps a plan row" (0185:74-79); Overbook refused without its permission (the test only compares permission IDs); calendar re-checked on Confirm and Change hours; defects 1-4 above.

## Rulings the packet made for the owner

- The every-permission ("all") role holds the Overbook permission the moment it is minted; the brief said "granted to no role by default".
- Refuse, never auto-cancel, on leaving the states; archive counted as covered by the existing any-live-booking refusal.
- Find-first-available deferred.

## Generic?

Yes: no industry words in runtime code; plan, release and overbooking ride existing Customize kinds (`declareResourceBlock`, `limitBookingStates`) and the AI drafter uses the same draft function as the form.
