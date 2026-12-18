# RESOURCE-ALLOCATION-1 — one allocation block for every owner-built resource

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full

**Exists (evidence).** Bookable resource and roles (`booking-slot.ts`), one engine and one row set
(`platform.booking_commitments`, `booking_apply` 0141), status blocks and skill matching (`booking-rules.ts`),
the step at which booking is allowed (`limitBookingStates`). **Built here:** (1) a record cannot leave its
bookable states while its booking is live (`release` on `limitBookingStates`); (2) a named resource's plan on
`declareResourceBlock` (widened, no new kind): working calendar, days off, capacity N, overbooking; (3) proof
that a technician/work order and vehicle/delivery use the same block as an asset/rental order.
**Not built (follow-ups):** find-first-available (needs a new availability read capability; not started);
release for class roles (refused with a sentence); automatic release (cancel inside the move).

## Review items -> what changed (fix lane, base ec193a1)

1. Guard on one writer only -> the check moved into `assertRecordStateMove` (`record-state-move.ts`), which every
   writer of a state column calls (census: `record-state-writers`), so a move by a person, stock, line stock,
   fulfilment, purchasing, posting or settlement is refused alike. Archive: already refused for any live booking
   by `require_record_archivable` (0088); decided, tested, not duplicated. PG test drives each writer's check and
   archive; control `allocation-release-every-writer`. "Every move" sentence corrected (approver text names writers).
2. Race / isolation -> `booking_release_due` raises outside READ COMMITTED; two-session Hold vs Cancel race in
   both orders (hold first: refused by the release check itself) and a REPEATABLE READ race. Controls
   `allocation-release-race`, `allocation-release-read-committed`.
3. Rows already outside the states -> the approver's and the form's sentences say they keep the booking until
   cancelled or returned and can only move back in; the check is by target state, so moving back in is allowed.
- Architecture gate red -> 0185 replaces the 0088 exclusion BY NAME (`booking_unit_one_at_a_time`); the three
  controls on it (this packet's, BOOKING-1 `unit-exclusion`, G19 `booking-class-outage-overlap`) are retargeted
  to the live text and are now classified; `CLASSIFIED` 1238; `expected-red-live-target` 13/13.
- Grants (corrected): migration 0184 ADDS `GRANT EXECUTE` on `north_star_internal.booking_release_due` to
  `north_star_runtime` AND `north_star_module_runtime` (the writer check runs under it, as
  `move_approval_consumed_here` 0119). Read-only SECURITY DEFINER, pinned search_path, tenant from trusted settings.
- Release box alone -> works (open + limit in one change; unit test). First due role only -> details list all (`slotIds`).
- Class role cannot carry release -> follow-up. Migrations 0184/0185 and reader rungs 127/128 are claims.
- Controls on pre-existing protections -> `allocation-overlap-capacity-one` now mutates the 0185 exclusion this
  packet wrote; `allocation-released-before-cancel` retargeted to the moved check (same mutation idea).

## Built: the plan (brief items left out)

- `declareResourceBlock.choices.plan` -> `resourcePlan` on every unit Hold of the resource. Calendar {ISO days,
  from, to} in the business time zone; days off = owner-built record with a link to the resource and two dates;
  capacity = a whole-number field of the resource (blank = 1); `overbook` mints "Overbook <role>" per role (same
  binding + `overbook: true`, person confirms) under a NEW permission copied from the owner's edit permission;
  Customize lists it in no staff role (the "all" admin role holds every permission by definition).
- Enforcement (0185): one BEFORE trigger on `booking_commitments` (every booking writer) refuses
  `booking.outsideWorkingCalendar`, `booking.resourceTimeOff`, and over-capacity as an exclusion violation
  (answered `booking.noLongerAvailable` as before); the diary row lock serializes the count. Compiler admits a plan
  only on a unit Hold and Overbook only with a capacity; operation reader 128.
- Visual builder: "When is X available?" form (`customize-screen.ts`); AI drafter: same `draftResourceBlock`
  with capacity fields and days-off sources listed in the prompt.

## Gates (lane, final code head)

- Typecheck (5120 MB), ESLint + Prettier on touched files, `regen-shared --check`: pass. Schema snapshot regenerated.
- Unit: resource-allocation 14/14; customization-upgrade 105/105; customize-forms 32/32; rental-customize-discovery
  57/57; ai-draft 17/17, slice2 21/21, gates 11/11; booking-slot(-ui/-ui-states/-tracked) 15/16/15/11;
  booking-set 24/24; reader-rung-registry 4/4; unit-down 6/6; x30-approval-block 7/7.
- Architecture: expected-red-live-target 13/13; record-state-writers 10/10. PostgreSQL: resource-allocation 8/8;
  booking-commitments 41/41; booking-class-reservation 35/35.
- Expected-red `--run`: this manifest 10/10 killed and restored; BOOKING-1 `unit-exclusion` and G19
  `booking-class-outage-overlap` (retargeted) reproduced; `validate` OK (3888 entries). booking-slot-ui-states PG 6/6.

## Test it yourself

1. Customize: Technician (Name, Skill), Work order (Name, Skill, states Open/Cancelled), Time off (Name, From,
   To dates, link Technician), Vehicle (Name, Capacity number), Delivery (Name). Make Technician and Vehicle
   bookable; add a Technician role on Work order and a Vehicle role on Delivery.
2. "When can Technician be booked": tick Open and the give-back box. "When is Technician available": Mon-Fri,
   08:00-17:00, days off in Time off. "When is Vehicle available": capacity Capacity, allow overbooking.
3. Review, approve, activate. Hold Sam 07:00-09:00: refused; on a Time off day: refused; 09:00-12:00: held.
   Cancel the work order: refused until the booking is cancelled.
4. Vehicle Capacity 2: two overlapping deliveries hold, a third is refused; "Overbook Vehicle" (needs its
   permission) holds it.

**Decisions.** Refuse rather than auto-cancel, by target state, in the single writer check; the plan is read from
each booking row's own Hold binding; overbooking is its own operation and permission, not a flag on the Hold.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"RESOURCE-ALLOCATION-1","base":"3071170a5acda7a1bd0b53bcec4081c6be1a32cc","head":"cf8686ded7a6112ddf4bb9ef47e2fd28ad09f627","changedPaths":["apps/web/src/customize-screen.ts", "db/migrations/0184_booking_release_guard.sql", "db/migrations/0185_booking_resource_plan.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/booking-binding-schema.ts", "packages/canonical-model/src/booking.ts", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/booking-rules.ts", "packages/customization/src/booking-states.ts", "packages/postgres-provider/src/record-state-move.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BOOKING-1.expected-red.json", "test/evidence/G19-CLASS-RESERVATION.expected-red.json", "test/evidence/RESOURCE-ALLOCATION-1.expected-red.json", "test/helpers/reachability-producers.ts", "test/postgres/resource-allocation.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/resource-allocation.test.ts"],"symbols":[]}
```
