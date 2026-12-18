# RESOURCE-ALLOCATION-1 — one allocation block for every owner-built resource

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full

**Exists today (file evidence).** Any owner-built record type can be declared bookable
(`declareBookableResource`, `packages/customization/src/booking-slot.ts:69`) and any owner-built
record can allocate it for a time range in a named role (`declareBookingSlot`, same file :145): Hold
(planned), Confirm, Change hours, Hand over / Return (in progress / done) on one engine and one set of
rows (`platform.booking_commitments`, `booking_apply` in `db/migrations/0141_booking_state_limit.sql`).
Capacity 1 (unit) is an exclusion constraint (`0088`); capacity N (pool) exists in the engine.
Unavailable periods by status (`declareResourceBlock`), skills/attributes matching
(`declareResourceEligibility`, `booking-rules.ts`), availability over a window for an anchor plus up
to 15 candidates (`BOOKING_AVAILABILITY_MAX_AMONG`, `booking.ts`), and the step at which booking is
allowed (`limitBookingStates`, `booking-states.ts`) all exist. Company boundary: `booking_apply`.
**Missing.** (1) A record leaving its bookable states kept its booking ("A booking made in an allowed
state is kept", `booking-states.ts` header) — a cancelled work order kept its technician. (2) No working
calendar per resource (the business calendar gives only a time zone). (3) No overbooking permission.
(4) Customize declares unit roles only (pool authored by hand). (5) No proof the block serves
non-rental pairs. **Slice built:** (1) and (5). **Follow-ups (not built):** working calendar and
date-range unavailability per resource; explicit overbooking permission; pool capacity through
Customize; automatic release (cancel the booking as part of the move instead of refusing it).

## Claims

1. `limitBookingStates` is widened (no new change kind) with `release: true`. The member writes
   `booking.releaseOutsideStates` on the role's Hold and removes it when the limit is opened; a
   limit without it keeps its bytes and revision. Visual builder: a checkbox on the existing "When can
   … be booked?" form. AI drafter: the same draft function (`release`, `canRelease` listed).
2. Compiler admits the rule only on a limited unit or pool Hold (`bookingDeclarationProblem`). A
   release declaring it needs operation reader 127 (`BOOKING_RELEASE_OPERATION_READER`).
3. After a move's UPDATE, in the same transaction, the interpreter asks
   `north_star_internal.booking_release_due` (migration **0184**, read only, runtime login) which
   released roles of the record still hold a live booking (hold not past its deadline, confirmed,
   in use) while the record's stored state is outside the limit, and refuses the move
   (`MODULE_OPERATION_PRECONDITION_REFUSED`, reason `bookingReleaseRequired`). Hold/Confirm outside
   the states stay refused by 0141, so a record outside them holds no live booking in that role.
4. Proof: a rental asset on a rental order, a technician on a work order (skill-matched) and a vehicle
   on a delivery are built only from Customize members and allocate through the same block, rows
   and refusals (`test/postgres/resource-allocation.test.ts`).

## Gates (lane)

- Typecheck (5120 MB), ESLint and Prettier on touched files: pass.
- Unit: `resource-allocation`, `booking-slot-ui-states`, `customize-forms`, `rental-customize-discovery`: 110/110.
- PostgreSQL: `resource-allocation` 3/3 (new), `booking-slot-ui-states` 6/6 (neighbour).
- `regen-shared --check`: pass. `check-expected-red.sh` validate: OK. `db/schema.snapshot.json`: only
  the 0184 function and its grants added (local collation reordered an overload pair; not kept).
## Controls (silent-harm claims) — `test/evidence/RESOURCE-ALLOCATION-1.expected-red.json`

| Claim | Mutation | Red |
| --- | --- | --- |
| Overlapping confirmed allocation of a capacity-1 resource refused | exclusion covers `inUse` only (0088) | killed, restored |
| Another company's resource never allocated | drop owner-company comparison (0141) | killed, restored |
| A cancelled document keeps no allocation | interpreter reads the second due role | killed, restored |

Allocation outside a working calendar: **not built**, so no claim and no control.
## Test it yourself

1. In Customize add record types Technician (Name, Skill) and Work order (Name, Skill); give Work
   order states Open and Cancelled (Cancel, Reopen).
2. Make Technician bookable and add a Technician role on Work order; under "When can Technician be
   booked on a Work order?" tick Open and "Cancel or return the booking before the Work order leaves
   these states". Review, approve, activate.
3. Create technician Sam (Electrical) and a work order (Electrical). Hold and confirm Sam 09:00-12:00.
   A second work order holding Sam 11:00-13:00 is refused; 12:00-13:00 is accepted.
4. Press Cancel on the first work order: refused ("Cancel or return the booking on this record
   before it moves to this state."). Cancel the booking, then Cancel the work order: it moves.
## Decisions

- Refuse the move instead of cancelling the booking for the owner: a read-only guard, no new booking
  write path or grant; automatic release is a follow-up.
- Rule rides the Hold binding (no new catalog key); SQL reads the stored state after the UPDATE, so
  every move out of the limit is covered, including moves added later.
- Migration 0184 unavoidable (the runtime login cannot read booking rows). No permission or grant widened.
- Shared files edited minimally: `module-runtime-interpreter.ts` (one guard), `customize-screen.ts` (one form).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"RESOURCE-ALLOCATION-1","base":"3071170a5acda7a1bd0b53bcec4081c6be1a32cc","head":"ecdf5b288af5dec33adab4ed7736c776ae2559e5","changedPaths":["apps/web/src/customize-screen.ts", "db/migrations/0184_booking_release_guard.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/booking-binding-schema.ts", "packages/canonical-model/src/booking.ts", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/booking-states.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/RESOURCE-ALLOCATION-1.expected-red.json", "test/helpers/reachability-producers.ts", "test/postgres/resource-allocation.test.ts", "test/unit/resource-allocation.test.ts"],"symbols":[]}
```
