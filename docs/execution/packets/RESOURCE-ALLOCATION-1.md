# RESOURCE-ALLOCATION-1 — one allocation block for every owner-built resource

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50594610357

**Exists (evidence).** Bookable resource and roles (`booking-slot.ts`), one engine and one row set
(`platform.booking_commitments`, `booking_apply` 0141), status blocks and skill matching (`booking-rules.ts`),
the step at which booking is allowed (`limitBookingStates`). **Built:** (1) release: a record cannot leave its
bookable states while its booking is live; (2) a named resource's plan on `declareResourceBlock` (widened, no
new kind): working calendar, days off, capacity N, overbooking; (3) find first available on the availability
read; (4) proof that technician/work order and vehicle/delivery use the same block as asset/rental order.
**Follow-ups:** class-role release; auto release; capacity >1 at hand-over (`booking_open_unit` takes one In use; on
the form); plain availability segments ignore the plan (find-first honours it); a "find first" button on records.

## Second review (a1a8747) -> what changed (fix lane)

1. Plan skipped when the row's Hold has none -> the plan binds the RESOURCE (ruling 1). `booking_guard_plan`
   reads the type's current plan from the active release (`booking_current_plan`) at booking time for every
   row, stamps it on top-level unit rows (or strips a stale one) so the exclusion knows plan rows, and applies
   calendar/days off to class placements (which stay one at a time). Tests: role added after the plan (03:00,
   Sunday, day off refused); placement-shaped insert at 03:00 refused; Confirm and Change hours re-checked.
   Controls `allocation-plan-by-resource`, `-class-placement-calendar`, `-recheck-on-confirm`.
2. Approver told nothing -> `render.ts` `resourcePlanChangeSentences`: added/changed/removed in plain words
   (days and hours, days-off record type and dates, "up to the number in X at once (blank means one)", the
   Overbook action and its permission held by no role until granted by name, bookings already made keep their
   times); the form's review page shows the rendered diff. Removing a plan retires the Overbook action (its
   permission stays active, unused: a retired one is refused by `bookingDeclarationProblem`). Unit tests (8).
3. Two sessions, last place -> PG test (capacity-1 plan; last of 2): exactly one wins, behind the diary row
   lock. Control `allocation-last-place-two-sessions` (breaks the count).
4. Malformed day off -> only the resource's own rows are read (filter before any range; ordered bounds only);
   a To before From refuses that resource with `booking.invalidResourceTimeOff` (plain sentence), never
   another resource. Control `allocation-malformed-day-off`.
- Find first available (ruling 4) -> `platform.booking_first_available` (0185; NEW GRANT to
  `north_star_runtime`, read only, SECURITY DEFINER, pinned search_path), reached by `availability.first`
  {seconds} on the existing availability read: same reads, company, blocks and skill match; each candidate
  start is tested by the writer's own check (`booking_plan_refusal`, mode search). PG test; control
  `allocation-first-available-honours-plan`.
- Overbook explicit-only (ruling 3) -> `staff_role_catalog` (0118 body re-created in 0185; minimal edit in
  role code) and its mirror `staffRoleGrants` leave Overbook permissions out of "all"; a role naming it holds it.
  Integration: OWNER-SEAT-1's `staff_selected_grants` must union `booking_explicit_permissions`. Controls
  `allocation-overbook-explicit-only`, `-mirror-explicit-only`, `-needs-its-permission` (person refused).
- Plain sentences for `outsideWorkingCalendar`, `resourceTimeOff`, `invalidResourcePlan`, `invalidResourceTimeOff`;
  the form says a booking fits one day's hours (no overnight), buffers count, capacity binds hold/confirm only.
- Form adds/removes a plan keeping a status block (`draftResourcePlanChange`); set roots strip `resourcePlan`/`overbook`.
- Controls: `allocation-release-every-writer` now kills on real writers (new file
  `resource-allocation-writers.test.ts`: document stock confirm, line stock discard, posting issue, archive, via the
  runtime) plus `allocation-release-document-stock`, `-line-stock`, `-posting`. Purchasing, fulfilment and
  settlement move only platform orders, which cannot host a booking role (`draftBookingSlot` refuses; pinned by a
  test); the synthetic check test is kept for them. `allocation-release-race` now blinds the check to the racing
  unconfirmed hold (moving it before the UPDATE survived: the runtime locks the row earlier). New: `allocation-working-days`, `allocation-ordinary-never-overlaps-plan`.
  `allocation-other-company-resource` still certifies a pre-existing protection (kept, labelled).
- Retargeted: X42-S2 `unverified-release`/`field-approval` -> 0185; `day-off`, `capacity-n`, `overbook-only-*` -> new check; `CLASSIFIED` 1248.

## Gates (lane, final code head)

- Typecheck (5120 MB), ESLint + Prettier on touched files, `regen-shared --check`, schema snapshot + check-schema
  (185 applied, drift PASS). Unit: resource-allocation 23/23, customize-forms 32/32, booking-set 25/25, upgrade 105/105,
  booking-slot-ui 16/16 (-states 15, -tracked 11), ai-draft 17/17 (slice2 21, gates 11), learn-guide 9/9, rental
  discovery 57/57, unit-down 6/6, x30 7/7, reader-rung 4/4; expected-red-live-target 13/13, record-state-writers 10/10.
- PostgreSQL: resource-allocation 16/16, resource-allocation-writers 3/3, booking-commitments 41/41, class-reservation
  35/35, booking-slot-ui-states 6/6, staff-company-memberships 18/18, booking-slot-customize 1/1, unit-down 1/1.
- Expected-red `run`: this manifest 24/24 red and restored (validate OK, 3902 entries); X42-S2 retargeted 2/2.
  Not green in sandbox: repository-hygiene "matrix lock" (needs real `docker ps`; untouched by this packet).

## Test it yourself

1. Customize: Technician (Name, Skill), Work order (Name, Skill, states Open/Cancelled), Time off (Name, From,
   To dates, link Technician), Vehicle (Name, Capacity number), Delivery, Inspection. Make Technician and Vehicle
   bookable; Technician roles on Work order and Inspection, Vehicle role on Delivery.
2. "When is Technician available": Mon-Fri 08:00-17:00, days off in Time off; review shows those sentences.
   "When is Vehicle available": capacity Capacity, allow overbooking; review names the Overbook action and says
   no role holds it until granted. Approve and activate.
3. Inspection holds Sam 07:00 or on a Time off day: refused; find first available (2 h) offers the next working
   slot. Vehicle Capacity 2: two hold, a third is refused; Overbook only for a role granted it by name.

**Decisions.** Refuse, never auto-cancel; the plan binds the resource, read at booking time; Overbook explicit-only.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"RESOURCE-ALLOCATION-1","base":"3071170a5acda7a1bd0b53bcec4081c6be1a32cc","head":"c614fb69bf3f11266527eefb78c1538471d318d8","changedPaths":["apps/web/src/customize-screen.ts","db/migrations/0196_booking_release_guard.sql","db/migrations/0197_booking_resource_plan.sql","db/schema.snapshot.json","docs/execution/packets/RESOURCE-ALLOCATION-1.md","package.json","packages/canonical-model/src/booking-binding-schema.ts","packages/canonical-model/src/booking.ts","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/reader-rungs.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/booking-rules.ts","packages/customization/src/booking-set.ts","packages/customization/src/booking-states.ts","packages/customization/src/learn-guide.ts","packages/customization/src/render.ts","packages/postgres-provider/src/booking-availability.ts","packages/postgres-provider/src/record-state-move.ts","packages/runtime/src/refusal-sentences.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BOOKING-1.expected-red.json","test/evidence/G19-CLASS-RESERVATION.expected-red.json","test/evidence/RESOURCE-ALLOCATION-1.expected-red.json","test/evidence/X42-S2.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/resource-allocation-writers.test.ts","test/postgres/resource-allocation.test.ts","test/unit/customization-booking-set.test.ts","test/unit/customization-upgrade.test.ts","test/unit/resource-allocation.test.ts"],"symbols":[]}
```
