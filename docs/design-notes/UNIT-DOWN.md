# UNIT-DOWN · A unit in repair cannot be booked, and is bookable again when the repair is done

**Status: DESIGNED (2026-12-06, cloud lane, no product code).** Base `origin/main` `79fdcdac3` (after
BOOKING-SLOT-1, PR #202). Inputs: audit `docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md` row S12b and
build item 3; `docs/design-notes/X20-RESOURCE-BLOCKED.md`; `docs/design-notes/BOOKING-SLOT.md` §3.3 and
slice 2; the BOOKING-SLOT-UI design (branch `packet/BOOKING-SLOT-UI-DESIGN`, `BOOKING-SLOT-UI.md:300`);
`docs/design-notes/X3-GUARDED-MOVES.md`. Owner rulings: building blocks (any resource type and any record
type can drive a block), plain sentences, the AI drafter can propose it, booking policy is per business.

## 1. The problem, with a rental and repair business

A rental company has an Equipment record type (units U-1 … U-9), booked by class through Equipment type
(audit S11) and, from BOOKING-SLOT-UI-1, also by named unit from the order page. It has a Repair order type
with a link to Equipment and a lifecycle Open → In repair → Waiting for parts → Done, plus Cancelled.

1. Monday, U-3 comes back from a rental with a hydraulic leak. The workshop opens Repair order RO-17 for U-3
   and moves it to **In repair**.
2. From that moment the counter clerk must not be able to hold U-3, the class solver must not pick U-3 for an
   anonymous Equipment-type reservation, and the availability picker shows U-3 as **Down**.
3. U-3 already had a confirmed booking for Thursday (order RO-A). It must not disappear. Either the move to
   In repair is refused until someone moves the booking, or the booking is flagged on order RO-A and on U-3.
   Which one is the business's choice.
4. Wednesday, RO-17 moves to **Done**. U-3 is bookable again with no other edit. Had RO-17 been **Cancelled**,
   the same.
5. A second repair order RO-18 on U-3 is still In repair when RO-17 is Done. U-3 stays down.

Another business picks other states (a fabricator blocks a mill while its Maintenance job is "Scheduled" or
"Running"; a carrier blocks a trailer while an Inspection is "Failed"). Nothing names Repair or In repair in
code.

## 2. What exists on main

**Runtime (X20, migration 0090).** A block is a predicate "the resource's own stored enum is one of these
values", carried as `resourceBlocks` on an active `booking.commitment/v1` binding
(`packages/canonical-model/src/booking-binding-schema.ts:34-40,51`). The release supplies the operand:
`booking_block_operand` finds the predicate on any active booking operation whose `resourceEntity` is the
entity (`db/migrations/0090_booking_resource_blocks.sql:4-19`); `booking_eval_block` reads the one column
(`:21-31`, NULL when unresolvable); named writers call `booking_require_unblocked` from the commitment
trigger (`:62-104`, call at `:82`; codes `booking.invalidResourceBlock`, `booking.resourceBlocked`); the class
solver excludes `booking_blocked_members` (`:45-55`, used by 0091:370 and 0126:158,221,378); availability
returns `blocked` and `conflict` (`:1035`, `:1066-1072`; conflict = blocked and a live non-outage claim
overlaps, `booking_block_conflict` `:918-925`). A status edit takes only its own row and always succeeds;
existing claims stay and read as a conflict (X20 "Existing commitments and reads"). The compiler requires a
required, internal/public enum field on the resource, selected by every availability query
(`packages/canonical-model/src/booking.ts:445-479`).

**Customize.** `declareResourceBlock` (`packages/customization/src/booking-rules.ts:44-48`, drafter `:375-402`,
apply `:449-510`, registered `ai-draft-kinds.ts:171`, `apply.ts:290`). Offers come from `bookingRuleTargets`:
a resource is offered only when an active operation has the booking capability (`:113-116`) and the entity
has an availability query (`:180`); its fields must be **required** enums selected by every availability
query (`:183-195`).

**BOOKING-SLOT-1.** `declareBookingSlot` writes Hold/Confirm/Cancel operations with
`booking.commitment/v1` bindings (`booking-slot.ts:690-733`) and the first slot mints the availability query by
copying the resource's Q0 get selections at that moment (`:480-510`); the copy is never grown later (`:686-687`).

**Precedents.** Linked lifecycle state as an operand of a move guard (X3, `X3-GUARDED-MOVES.md` "Member shape":
"a lifecycle state (own or linked)"); one-hop links resolved by `resolveValidationPath`
(`packages/canonical-model/src/formula-validation-path.ts:9`). Diary lock for archive
(`platform.lock_record_allocations`, `0050_booking_commitments.sql:565-574`); endpoint row locks
(`booking_lock_endpoints`, `0053_booking_authority.sql:186-201`).

## 3. Does S12b work on main now? No — four independent reasons

Traced statically on `79fdcdac3` (no `node_modules` in this lane; slice 1's first commit turns each into a
probe in `test/unit/rental-customize-discovery.test.ts`).

| # | Why the walkthrough's "U-3 Down" block is still refused | Where |
| --- | --- | --- |
| R1 | **Order.** The S12b probe runs before S13, so no booking operation exists yet. | discovery test `:221` before `:227` |
| R2 | **Wrong resource / class only.** S13 books Truck, not Equipment. Equipment is a **class member** (S11). Class bindings carry `resourceEntity` = the class (`booking-class.ts:319`), so no operation has `resourceEntity` = Equipment: no offer (`booking-rules.ts:176-178`) and no runtime operand (`0090:7-10`), so `booking_blocked_members` never excludes a Down member. | as cited |
| R3 | **Status is optional.** The walkthrough creates Status without `required` (discovery `:190`; `apply/field.ts:286`). The offer and the compiler take required enums only (`booking-rules.ts:190`, `booking.ts:461`). X20 treats a missing value as blocked, so an optional field cannot simply be admitted. | as cited |
| R4 | **Lifecycle state and later fields are invisible.** A lifecycle's state is a derived field (`apply/lifecycle.ts:419`), not a `fields` row, and lifecycle deliberately does not add it to booking availability queries (`:503-507`); a field added after the first slot is never copied into the availability query (`booking-slot.ts:686-687`). Neither can be offered. | as cited |

It works only in a narrow case: a named slot on the resource, and a required choice field that existed
before that slot. Nothing links a repair order to the block at all.

## 4. Options and recommendation

| Option | How the repair blocks the unit | Verdict |
| --- | --- | --- |
| A. Workflow writes the unit's Status | A workflow on the repair order's move sets Equipment.Status = Down; Done sets Ready | **Rejected.** Asynchronous (the window between move and write allows bookings with no flag), and one shared field for many drivers: RO-17 Done sets Ready while RO-18 is still In repair — **silent** harm (scenario step 5). Workflow actions also need code (audit S36 note). |
| B. The move writes the unit row in the same transaction | A new transition effect "set linked record field" | **Rejected.** Same shared-field problem; a cross-record write in the move writer; takes the unit row after the repair row, the reverse of the booking writer's order. |
| C. **Driven block, read at decision time** | A declared rule: "{Resource} is blocked while a linked {Driver} is in one of these states." Booking evaluates it with the own-status rule wherever X20 evaluates blocks. Nothing is written to the unit. | **Recommended.** Many drivers OR together, so the block ends only when the last one leaves its blocking states; Done, Cancelled and archive end it with no extra edit; any record type with a link to any resource type can drive it; the state set is per business. |

Plus the glue for R1-R4 so the unit's **own** Down status works (slice 1), and a per-business choice for an
overlap: **flag** (default) or **refuse the move** (slice 3).

## 5. Customize patch kinds

### 5.1 `declareResourceBlock` — existing kind, glue only (slice 1)

- **G1 lifecycle state as the status (R4).** Offer the resource's lifecycle state field (values = the
  machine's state IDs) beside required enums. It is required by construction. The compiler rule
  (`booking.ts:445-479`) accepts a field that is either a `fields` row as today or the stored state field of an
  active machine on the resource.
- **G2 grow the availability selection (R4).** When the chosen field is not selected by the minted availability
  query, apply adds one selection to it (id derived as `selectionId` does, `booking-slot.ts:137`). This is the
  one sanctioned growth: `availabilityIntact` compares permission, scope and read model, not selections
  (`:515-538`). The added selection is under the availability permission that already reads the resource.
- **G3 required stays required (R3).** No change to X20's "missing blocks". The walkthrough declares Status
  as `required: true` at creation (discovery step S05) or uses Equipment's lifecycle (G1). The drafter's
  refusal names the cause (§6).
- **G4 class members (R2).** `booking.class/v1` gains optional `memberBlocks` (same `BookingResourceBlocks`
  shape), meaning "a member of this class is blocked when its own field has one of these values".
  `bookingRuleTargets` offers each class's member entity with the class operation as the anchor.
  `booking_block_operand` also matches an active class operation whose `memberEntity` is the entity and that
  carries `memberBlocks`. The compiler requires all carriers for one entity (unit `resourceBlocks` and class
  `memberBlocks`) to agree, as today for units. A separate key, because the class record's own status
  (X20: "check the class itself") stays `resourceBlocks` on the class binding.
- **G5 walkthrough order (R1).** The S12b probe moves after a slot or class that books Equipment exists.

### 5.2 `declareResourceBlockDriver` — new kind (slice 2)

```ts
export const BlockDriver = z.strictObject({
  blockedEntity: id,      // the resource (unit) or class-member entity
  relationId: id,         // manyToOne from driverEntity to blockedEntity, joinEligibility 'query'
  driverEntity: id,
  fieldId: id,            // driver's lifecycle state field, or a required enum on the driver
  values: z.array(id).nonempty(), // distinct; never every value of the field
  whenBooked: z.enum(['flag', 'refuse']), // 'refuse' admitted from slice 3
});
export const ResourceBlockDriverPatch = z.strictObject({
  kind: z.literal('declareResourceBlockDriver'),
  targetId: id,                 // relationId: one driver rule per link
  declarationRevision: id,      // ns:revision.booking_rule_<sha256([kind, targetId, choices])>, as revision()
  choices: z.strictObject({ anchors: z.array(anchor).nonempty(), availability: z.array(read).nonempty(),
    driver: BlockDriver }).nullable(),       // null retires this exact revision
});
// Drafter input
{ kind: 'declareResourceBlockDriver', blockDriver:
  { action: 'declare', relationId, fieldId, values, whenBooked? } | { action: 'retire', relationId } }
```

- **Where it lives.** A new optional `blockDrivers: BlockDriver[]` key on `booking.commitment/v1` and
  `booking.class/v1` bindings. Apply writes the entry on **one** anchor operation (the X20 no-copy rule,
  `BOOKING-SLOT.md` §3.3 item 1): a unit operation whose `resourceEntity` is `blockedEntity`, or a class
  operation whose `memberEntity` is. The runtime unions entries across active operations by `blockedEntity`.
  The compiler requires entries with the same `relationId` to agree and `blockedEntity` to match the carrying
  binding.
- **Offers** (`bookingRuleTargets().drivers`): for each blockable entity (unit or class member, as §5.1), every
  active manyToOne relation into it whose source is a different record type with a Q0 list, and on that
  source its lifecycle state field and its required internal/public enums with their values. Retired
  relations, fields and states are not offered.
- **Retire rules.** Retiring the relation, the field, or a state named by a driver is refused while the driver
  is active (dependency, as `retiredBookingRules` releases them, `booking-rules.ts:424-441`). Retiring the
  anchor slot is refused as BOOKING-SLOT §3.3 item 2; the drafter emits retire-driver → retire-slot →
  re-declare-driver on a surviving anchor in one change set. A lifecycle that grows a state leaves it
  non-blocking until the business re-declares.
- **Preview sentence** (plain, labels only): "{Resource} can't be booked while a linked {Driver} is {State 1}
  or {State 2}. If it already has bookings, {they are flagged on the booking | the move is refused until they
  are moved or cancelled}."
- **The AI drafter** registers `declareResourceBlockDriver` in `ai-draft-kinds.ts` with the offers and
  `BlockDriver` described for the model ("Pick the link from the driving record to the resource, the states
  that put the resource out of service, and what happens to existing bookings"). Golden: "Equipment in repair
  can't be rented" → driver on Repair order → Equipment, states In repair and Waiting for parts, flag.

### 5.3 Runtime (one function family, migration M1)

- `booking_eval_block(t,e,id,operand)` becomes "own-status matches **or** any driver matches", where a driver
  matches when an unarchived row of `driverEntity`, in the same tenant and environment, has the relation's
  stored link = `id` and its field ∈ `values`. Any company (§8.4). One SQL statement per driver entity;
  `booking_blocked_members` evaluates drivers set-based for all members (one `EXISTS … = ANY(record_ids)`).
- Operands resolve from the active release's storage target payload (relation column and field column, as
  0090 resolves the own column). An unresolvable driver operand yields NULL: a named writer raises
  `booking.invalidResourceBlock`, class and availability treat the member as blocked (X20 rule unchanged).
- The availability flag and conflict are unchanged in shape. A new optional `blockedBy: [{driverTypeLabel,
  stateLabel}]` (release labels, never record identities) feeds the picker's reason.
- Owner usage (`packages/postgres-provider/src/booking-owner-usage.ts:24-60`, `platform.booking_owner_usage`)
  gains `blocked` and `conflict` per claim so the **order page** shows the flag (BOOKING-SLOT-UI-1 renders it).
- The reader floor: the new binding keys raise the operation-catalog reader rung, so activation is gated
  by `booking_activation_reader` (`0090:1123-1142`). Constant names in `reader-rungs.ts`; numbers provisional.

### 5.4 Refuse the move (slice 3, `whenBooked: 'refuse'`)

The move service (`packages/postgres-provider/src/record-state-move.ts:83`, `assertRecordStateMove`) calls
`booking_require_driver_move(...)` for a move whose **target** state is a blocking value of a `refuse` driver
and whose source state is not. In order: read the driver's link without a lock; register and lock the
unit's diary (`booking_resources … FOR UPDATE`, inserting it when absent, as the booking writer registers
targets); then the driver row is locked by the ordinary move; recheck the link (changed → `40001`, the move
retries). Then refuse when the unit has a **planned** claim (`hold` not expired, or `confirmed`) whose occupied
interval reaches past now. `inUse` possession never refuses (§8.1). This is the booking writer's order (diary →
endpoint rows, X20 "Lock order"), so no deadlock with a booking whose owner is the driver record itself. Under
`flag`, the move takes no booking lock at all.

## 6. Refusals, with exact sentences

**Customize** (new code `CUSTOMIZE_RESOURCE_BLOCK_DRIVER_CONFLICT`, so the drafting agent can tell it from
`CUSTOMIZE_BOOKING_RULE_CONFLICT`, `apply/booking-rule.ts:12`; three registrations: `apply/shared.ts:13-33` union,
`authoring-rules.ts:15-31` rule sentence, `customization-service.ts` repairable list, as `BOOKING-SLOT.md` §4):

| Cause | Sentence |
| --- | --- |
| no bookable target | "Choose a record type that is booked by unit or by class before choosing what blocks it." |
| relation not offered | "Choose a link from another record type to {Resource}. Unavailable ID: {id}" |
| field not offered | "Choose {Driver}'s status or a required choice field on it. Unavailable ID: {id}" |
| value not offered | "Choose values of {Field}. Unavailable ID: {id}" |
| every value chosen | "Leave at least one state of {Driver} that does not block {Resource}, such as Done; otherwise {Resource} could never be booked again once a {Driver} exists." |
| driver = resource | "A record type cannot block itself through its own link; use a block on its own status instead." |
| already declared | "{Driver} already blocks {Resource} through {Link}. Retire that rule first to change it." |
| `refuse` before slice 3 | "Refusing the move is not available yet; choose to flag the bookings instead." |
| retire a dependency | "{Field} decides when {Resource} is blocked. Retire that block rule first." |
| retire the anchor slot | "The role “{role}” carries the rule that blocks {Resource}. Retire that rule first, or let the assistant move it to another role." |

**`declareResourceBlock` glue (slice 1)** keeps today's two drafter sentences (`booking-rules.ts:384,390`) and
adds, when the only matching field is optional: "{Field} can be left empty, so it cannot decide whether
{Resource} is down. Make it required, or use {Resource}'s status." (stated cause, not the generic
"Unavailable ID").

**Runtime** (web sentences in the refusal taxonomy; codes are stable):

| Code | Sentence |
| --- | --- |
| `booking.resourceBlocked` (own status, existing) | "{Unit} is marked {state} and cannot be booked." (`BOOKING-SLOT-UI.md:300`) |
| `booking.resourceBlocked` with `blockedBy` | "{Unit} is out of service while a {Driver} is {State}, so it cannot be booked." |
| `booking.invalidResourceBlock` (existing) | "{Unit}'s availability cannot be checked right now; ask an administrator to republish the setup." |
| `booking.blockOverlapsBookings` (new, slice 3) | "{Unit} has bookings that this move would put out of service. Move or cancel them first, then try again." |

Flag (not a refusal): on the order page, per claim, "{Unit} is now out of service. Choose another unit or
cancel this booking." On the driver's move result under `flag`: "{Unit} has bookings that overlap; their
owners now see a warning." (no count, no owner identities — X20 privacy rule).

## 7. Migrations (provisional; the orchestrator assigns numbers)

- **M1 (slice 1+2, provisional `0128_booking_block_drivers.sql`, Critical):** replace `booking_block_operand`,
  `booking_eval_block`, `booking_blocked_members` (class `memberBlocks`, `blockDrivers`); add `blockedBy` to
  `platform.booking_availability`; add `blocked`/`conflict` to `platform.booking_owner_usage`; replace
  `booking_activation_reader` for the new keys. Slice 1 ships the `memberBlocks` half; slice 2 the drivers half
  (two migrations if the slices land apart).
- **M2 (slice 3, provisional `0129_booking_driver_move.sql`, Critical):** `booking_require_driver_move` and its
  grant to the runtime role. No table changes anywhere; pre-tenant (ADR-0066), so no transition is built.

## 8. Edge cases

1. **Block while the unit is out on rent.** U-3 is `inUse` on RO-A and breaks on site. The move to In repair
   is accepted under both policies (possession is a fact; `refuse` counts only planned claims). RO-A's
   return stays available (X20 writer table: return, pause, correct actuals are never blocked); an extension
   or a later end is refused (`changeInterval` adds future interval). Later bookings flag or, under
   `refuse`, are counted as planned claims only when they have not started.
2. **Overlapping blocks.** Own status Down and RO-17 and RO-18: OR. Clearing one leaves the others; U-3 is
   bookable only when none match. Control C1.
3. **Repair cancelled, archived or relinked.** Cancelled is not a blocking value → unblocked. An archived
   driver is ignored (`archived_at IS NULL`, as 0090:27) → unblocked; archive is an explicit, audited act. A
   driver relinked from U-3 to U-4 moves the block with the next decision. All read live; nothing to undo.
4. **Two companies.** Any company's driver row blocks the unit: the machine is physically down whoever
   repairs it. The evaluation is inside the definer function with trusted tenant and environment; it reveals
   only `blocked` and type/state labels, never the driver record or its company, and only after the
   availability read's existing Q0/Q2 grant checks on the unit (0090:1022-1023, 1062-1063). A reader without the unit's
   grant sees nothing new. Whether a company-B record may link a company-A unit is the relation's existing
   scope rule, unchanged.
5. **Class booking vs named unit.** Named: the hold is refused (`booking.resourceBlocked`). Class: the member
   is omitted from the solver and the picker; an anonymous class promise that becomes infeasible reads as a
   computed shortfall (X20); a class confirm that increases deficiency is refused (X20 writer table). An
   already-picked member keeps its pin and reads as a conflict until reassigned.
6. **Hold racing a move.** Under `flag`, a hold can commit on a snapshot taken just before the move commits;
   it then reads as a conflict exactly as a booking made the day before. Under `refuse`, the diary lock
   serializes them: whichever is second sees the other. Control C3.
7. **Dated repair.** A driver blocks from the move until the move out, with no dates; "the repair is booked
   for next Tuesday" is a dated outage (`recordOutage`, G19), not this rule. One-way door D1.
8. **Retirement and replay.** Retiring a driver unblocks from the next decision. Replay of an older claim
   uses the active release's operands (0090 header comment), as today.
9. **Unknown state value.** A driver row whose field holds a value outside the field's domain counts as
   matching (conservative, as X20's own-status NULL rule) — it can only appear after a storage fault.

## 9. One-way doors (recommendation first; owner accepts recommendations)

| # | Door | Recommendation |
| --- | --- | --- |
| D1 | A block is a **state** (no dates) or a dated interval taken from the driver | **State.** It matches "in repair now" and "back when Done"; dates are G19 outages and a later member can feed them. |
| D2 | Default overlap policy | **Flag**, with `refuse` per driver from slice 3. Refusing would make an on-site breakdown unrecordable; flagging is never silent because the flag is computed from live data on the unit and the order. |
| D3 | Cross-company drivers | **Any company blocks**, revealing only `blocked` and labels. |
| D4 | Binding keys | **Additive optional keys** `memberBlocks` and `blockDrivers` on the existing v1 bindings (strict objects; reader rung raised) rather than a v2 binding. |
| D5 | Driver conditions | **Lifecycle state or a required enum** on the driver, values only. Comparisons, dates and two-hop links are out. |

## 10. Test plan

Silent-harm controls (each one discriminating red, `AGENTS.md` §5):

| # | Claim | Test (file · name) | Red that proves it |
| --- | --- | --- | --- |
| C1 | One finished repair never unblocks a unit another repair still holds | P · `booking-block-drivers.test.ts` · `unit stays down while any driver is in a blocking state` | eval reads the latest driver row instead of EXISTS → hold succeeds |
| C2 | An existing booking is never cancelled by a block | P · same · `a block leaves confirmed and in-use claims untouched and flags them` | writer cancels overlapping claims → state changes |
| C3 | A hold racing a move never ends unflagged | P · same · `concurrent hold and move: refused, or held and conflict=true` (two sessions, injected barrier) | `blocked` read from the pre-lock snapshot → held with conflict=false |
| C4 | A blocked class member is never picked | P · same · `class solver omits a driver-blocked member` | `booking_blocked_members` without drivers → member picked |
| C5 | No crossed tenant, environment or company leak | P · same · `driver rows of another tenant never block; availability shows no driver identity` | trusted-tenant filter removed → block appears; `blockedBy` carries a record id → assertion fails |
| C6 | Under `refuse`, a planned claim always refuses the move; possession never does | P · `booking-driver-move.test.ts` · `refuse counts holds and confirmations, not in-use` | count includes inUse → on-site repair refused; omit diary lock → C3 variant both commit |
| C7 | The flag reaches the order page | P · `booking-owner-usage` · `owner usage marks a claim on a down unit` | `conflict` dropped from usage → no flag |

Ordinary tests: Customize unit tests for offers, every refusal sentence (§6), revision and retire round-trip,
anchor-retire chain, rename invariance (labels changed, behaviour equal); the discovery walkthrough flips S12b
and adds **S12c** (repair order drives the block), with the Repair order created with a link to Equipment and
a lifecycle; drafter golden (§5.2); BOOKING-SLOT-UI picker shows "Down" with the driver reason.

## 11. Slices

| # | Slice | Delivers | Test it yourself (under ten minutes) |
| --- | --- | --- | --- |
| 1 | **Down blocks** | G1-G5, `memberBlocks`, M1 first half, discovery probes R1-R4 then S12b flips to accepted | Mark U-3 Status = Down; the picker shows U-3 Down; Hold U-3 is refused with the sentence; set Ready; Hold succeeds. |
| 2 | **Repair drives it** | `declareResourceBlockDriver` (`flag` only), M1 second half, `blockedBy`, owner-usage flag, drafter, C1-C5, C7, S12c | Ask the assistant "equipment in repair can't be rented"; publish; move RO-17 to In repair; U-3 shows Down; a Thursday booking on U-3 shows the warning on its order; move RO-17 to Done; U-3 is free. |
| 3 | **Refuse the move** | `whenBooked: 'refuse'`, M2, move service call, C6 | Switch the rule to refuse; moving RO-17 to In repair is refused while U-3 has Thursday's booking; cancel it; the move succeeds. |

**Order.** All three mount booking and serialize with BOOKING-SLOT slice 2 (whose "no-copy block +
anchor-retire guard" items slice 1 relies on and should absorb if BOOKING-SLOT slice 2 is not yet chartered)
and with BOOKING-SLOT-UI-1 (`booking-owner-usage.ts`). Slice 3 also touches the move service, shared with X3
guards; no posting-kernel entry.
