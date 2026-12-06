# UNIT-DOWN · A unit in repair cannot be booked, and is bookable again when the repair is done

**Status: AMENDED (2026-12-06, cloud lane, no product code, no migration written).** Design read:
`docs/execution/reviews/UNIT-DOWN-design-read.md` (BUILD WITH AMENDMENTS, A1-A12; every item answered in §12 and in
the packet record). Base `origin/main` `79fdcdac3` (after BOOKING-SLOT-1, PR #202). Inputs: audit
`docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md` row S12b and build item 3; `docs/design-notes/X20-RESOURCE-BLOCKED.md`;
`docs/design-notes/BOOKING-SLOT.md` §3.3 and slice 2; the BOOKING-SLOT-UI design and its built slice 1
(`origin/packet/BOOKING-SLOT-UI-1`, §13); `docs/design-notes/X3-GUARDED-MOVES.md`.

**Owner rulings in force:** building blocks (works for any bookable resource and any repair-like record; never a
repair-only status); each business decides which states block booking; a unit is never blocked forever with no
way out; plain sentences; a company never sees another company's data. Where the review offered options this note
takes its recommended or safest one and marks it **orchestrator ruling (owner accepts recommendations)**, "OR-n".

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

## 3. Does S12b work on main now? No — five independent reasons

Traced statically on `79fdcdac3`; confirmed by the design read (R1-R4 true). Slice 1's first commit turns each into a
probe in `test/unit/rental-customize-discovery.test.ts`.

| # | Why the walkthrough's "U-3 Down" block is still refused | Where |
| --- | --- | --- |
| R1 | **Order.** The S12b probe runs before S13, so no booking operation exists yet. | discovery test `:221` before `:227` |
| R2 | **Wrong resource / class only.** S13 books Truck, not Equipment. Equipment is a **class member** (S11). Class bindings carry `resourceEntity` = the class (`booking-class.ts:319`), so no operation has `resourceEntity` = Equipment: no offer (`booking-rules.ts:176-178`) and no runtime operand (`0090:7-10`); `booking_blocked_members` asks for the operand by member entity (`0090:50-51`) and never excludes a Down member. | as cited |
| R3 | **Status is optional.** The walkthrough creates Status without `required` (discovery `:190`); a choice field gets its presence at `packages/customization/src/apply/field-definition.ts:69`. The offer and the compiler take required enums only (`booking-rules.ts:190`, `packages/canonical-model/src/booking.ts:462`). X20 treats a missing value as blocked, so an optional field cannot simply be admitted. | as cited |
| R4 | **Lifecycle state and later fields are invisible.** A lifecycle's state is a derived field (`apply/lifecycle.ts:419,438`), not a `fields` row, and lifecycle deliberately skips read-model queries (`:503-507`); the availability query is a one-time copy of the unit's Q0 get selections (`booking-slot.ts:480-510`, never grown, `:686-687`). | as cited |
| R5 | **A class-only member has no availability query** (new, A5). The offer returns nothing for an entity without one (`booking-rules.ts:179-180`), the compiler refuses a block when `!availability.length` (`booking.ts:470`), and the only code that mints an availability query is the named slot (`booking-slot.ts:503`); `booking-class.ts` mints none. So even after G1-G4 as first written, S12b stayed refused. | as cited |

It works today only in a narrow case: a named slot on the resource, and a required choice field that existed
before that slot. Nothing links a repair order to the block at all.

## 4. Options and recommendation

| Option | How the repair blocks the unit | Verdict |
| --- | --- | --- |
| A. Workflow writes the unit's Status | A workflow on the repair order's move sets Equipment.Status = Down; Done sets Ready | **Rejected.** Asynchronous (a window between move and write allows bookings with no flag), and one shared field for many drivers: RO-17 Done sets Ready while RO-18 is still In repair — **silent** harm (scenario step 5). Workflow actions also need code (audit S36 note). |
| B. The move writes the unit row in the same transaction | A new transition effect "set linked record field" | **Rejected.** Same shared-field problem; a cross-record write in the move writer; takes the unit row after the repair row, the reverse of the booking writer's order. |
| C. **Driven block, read at decision time** | A declared rule: "{Resource} is blocked while a linked {Driver} is in one of these states." Booking evaluates it with the own-status rule wherever X20 evaluates blocks. Nothing is written to the unit. | **Recommended.** Many drivers OR together, so the block ends only when the last one leaves its blocking states; Done, Cancelled and archive end it with no extra edit; any record type with a link to any resource type can drive it; the state set is per business. |

Plus the glue for R1-R5 so the unit's **own** Down status works (slice 1), and a per-business choice for an
overlap: **flag** (default) or **refuse the move** (slice 3).

**Is the block generic?** Yes, within stated limits: the blocked side is any booked resource or class member; the
driver is any header record type with a create-time link to it (limits: §9 D8, D9); the states are the business's;
nothing names repair, "In repair" or Down in code, types, tables or sentences (labels come from the release).

## 5. Customize patch kinds

### 5.1 `declareResourceBlock` — existing kind, glue only (slice 1)

- **G1 lifecycle state as the status (R4).** Offer the resource's lifecycle state field (values = the machine's
  state IDs) beside required enums. It is required by construction. The compiler rule (`booking.ts:445-479`) accepts
  a field that is either a `fields` row as today or the stored state field of an active machine on the resource.
  **The state column must carry its option domain in the storage payload** (the operand reads
  `fieldContract.enumOptionIds`, `0090:13-14`; an empty domain evaluates to blocked/invalid for every unit,
  `0090:29`). The compiler refuses the declaration when the materialized state column has an empty domain
  (control C13).
- **G2 grow the selection (R4).** When the chosen field is not selected by the minted availability query, apply adds
  one selection to it, id derived as `selectionId` does (`booking-slot.ts:137`; index-based under the availability
  stem). It cannot collide with the lifecycle's own state selection: lifecycle mints `…_<queryType>_state` ids and
  only on plain q0 reads (`apply/lifecycle.ts:503-514`), and skips read-model queries such as availability, so the
  two never name the same query or id, and applying lifecycle after G2 adds nothing to availability. This is the one
  sanctioned growth: `availabilityIntact` compares permission, scope and read model, not selections (`:515-538`);
  the writer re-verifies this after rebasing on BOOKING-SLOT-UI-1, which also edits `booking-slot.ts`. The added
  selection is under the availability permission that already reads the resource.
- **G3 required stays required (R3).** No change to X20's "missing blocks". The walkthrough declares Status as
  `required: true` at creation (discovery step S05) or uses Equipment's lifecycle (G1). The drafter's refusal names
  the cause (§6).
- **G4 class members, no availability query (R2, R5) — OR-1.** `booking.class/v1` gains optional `memberBlocks`
  (same `BookingResourceBlocks` shape): "a member of this class is blocked when its own field has one of these
  values". A class member needs **no availability query**: the runtime operand reads the member's stored column
  inside the definer function (as 0090 does for units), and the flag is exposed only after the class path's existing
  per-member Q0/Q2 grant checks (X20 "Preserve Q0 and Q2 grants for each target and member"). The grant that protects
  the member's status is therefore the member's **Q0 get permission**, and for a class member the compiler requires the
  chosen field to be required, an enum or lifecycle state, and **selected by the member entity's Q0 get query**
  (instead of "every availability query", which a class-only member does not have). A member that is also a named unit
  keeps today's rule as well. This is the safest option: no new query is minted and the compiler's unit rule is
  untouched. `bookingRuleTargets` offers each class's member entity with the class operation as the anchor;
  `booking_block_operand` also matches an active class operation whose `memberEntity` is the entity and that carries
  `memberBlocks`; all carriers for one entity (unit `resourceBlocks`, class `memberBlocks`) must agree. A separate
  key, because the class record's own status (X20: "check the class itself") stays `resourceBlocks` on the class
  binding. G5 of the first draft ("a slot or class") is now true for both.
- **G5 walkthrough order (R1).** The S12b probe moves after a class (or slot) that books Equipment exists.

### 5.2 `declareResourceBlockDriver` — new kind (slice 2)

```ts
export const BlockDriver = z.strictObject({
  blockedEntity: id,      // the resource (unit) or class-member entity
  relationId: id,         // manyToOne from driverEntity to blockedEntity, joinEligibility 'query'
  driverEntity: id,
  fieldId: id,            // driver's lifecycle state field, or a required enum on the driver
  values: z.array(id).nonempty(), // distinct; every blocking value must have a way out (A7)
  appliesTo: z.enum(['anyCompany', 'bookingCompany']), // default 'anyCompany' (A10, OR-9)
  whenBooked: z.enum(['flag', 'refuse']), // 'refuse' admitted from slice 3, lifecycle drivers only (A2)
});
export const ResourceBlockDriverPatch = z.strictObject({
  kind: z.literal('declareResourceBlockDriver'),
  targetId: id,                 // relationId: one driver rule per link
  declarationRevision: id,      // ns:revision.booking_rule_<sha256([kind, targetId, choices])>, as revision()
  choices: z.strictObject({ anchors: z.array(anchor).nonempty(), availability: z.array(read).nonempty(),
    driver: BlockDriver }).nullable(),       // null removes this exact revision
});
// Drafter input
{ kind: 'declareResourceBlockDriver', blockDriver:
  { action: 'declare', relationId, fieldId, values, appliesTo?, whenBooked? } | { action: 'remove', relationId } }
```

- **Where it lives.** A new optional `blockDrivers: BlockDriver[]` key on `booking.commitment/v1` and
  `booking.class/v1` bindings. Apply writes the entry on **one** anchor operation (the X20 no-copy rule,
  `BOOKING-SLOT.md` §3.3 item 1): a unit operation whose `resourceEntity` is `blockedEntity`, or a class operation
  whose `memberEntity` is. The runtime unions entries across active operations by `blockedEntity`. The compiler
  requires entries with the same `relationId` to agree and `blockedEntity` to match the carrying binding.
- **Offers** (`bookingRuleTargets().drivers`): for each blockable entity (unit or class member, §5.1), every active
  manyToOne relation into it whose source is a different record type with a Q0 list, and on that source its lifecycle
  state field and its required internal/public enums with their values. Removed relations, fields and states are not
  offered.
- **A blocking state needs a way out (A7, OR-2).** For a lifecycle driver, the drafter and apply **refuse** a choice
  in which any chosen blocking state has no path of active transitions to a state that is not chosen (terminal blocking
  states, or a loop among blocking states only), with: "{State} has no way out, so {Resource} would stay blocked until
  that {Driver} is archived. Choose a state that can move on to {a state that does not block}, or leave {State} out."
  This replaces the first draft's weaker "not every value" guard, which stays as its special case. An enum driver is
  edited directly, so every value has a way out; only the "not every value" rule applies. A later lifecycle edit that
  would cut the last exit from a chosen blocking state (removing a transition or a state) is refused as a dependency
  (next bullet).
- **Remove rules.** Removing the relation, the field, a state named by a driver, or a transition that is the last exit
  from a blocking state is refused while the driver is active (dependency, as `retiredBookingRules` releases them,
  `booking-rules.ts:424-441`). Removing the anchor slot or class is refused (BOOKING-SLOT §3.3 item 2) **and, as a
  hard precondition of slices 1 and 2, the anchor-removal guard exists for unit slots and for class operations**
  (A11 iii; today `booking-slot.ts` never mentions `resourceBlocks` and class operations carry no such guard); the
  drafter emits remove-driver → remove-slot → re-declare-driver on a surviving anchor in one change set. A lifecycle
  that grows a state leaves it non-blocking until the business re-declares.
- **Preview sentence** (plain, labels only): "{Resource} can't be booked while a linked {Driver} is {State 1} or
  {State 2}[, in any company | , in the booking's own company]. If it already has bookings, {they are flagged on the
  booking | moving a {Driver} to {State 1} or {State 2} is refused while that would affect bookings or class
  reservations. Creating a {Driver}, linking it to another {Resource} and restoring an archived {Driver} that is
  already in one of these states only flag the bookings}." (§5.4 for why).
- **The AI drafter** registers `declareResourceBlockDriver` in `ai-draft-kinds.ts` with the offers and `BlockDriver`
  described for the model ("Pick the link from the driving record to the resource, the states that put the resource
  out of service, and what happens to existing bookings"). Golden: "Equipment in repair can't be rented" → driver on
  Repair order → Equipment, states In repair and Waiting for parts, flag.
- **Prerequisite (A11 i).** Links are create-time only (`apply/link.ts:39-44`). A business whose Repair order type is
  already published without a link to Equipment cannot adopt this rule until "links on a published record type"
  (`ADD_LINK_LATER_CAPABILITY`) exists. Named as a dependency, not designed here; the walkthrough creates the type
  with the link.

### 5.3 Runtime (migration M1, §7)

The function family is: `booking_block_operand`, `booking_eval_block`, `booking_blocked_members`, **`booking_availability`
(the real definer is `north_star_internal.booking_availability`; 0091:327 only wraps it in `platform`)**,
**`booking_window_blocked`** (0110), `booking_live_resource`'s caller `booking_owner_live` (0128 of BOOKING-SLOT-UI-1)
and `booking_activation_reader`. Nothing after 0090 redefines the 0090 bodies.

- `booking_eval_block(t,e,id,operand,company)` becomes "own-status matches **or** any driver matches", where a driver
  matches when an unarchived row of `driverEntity`, in the same tenant and environment, has the relation's stored link
  = `id`, its field ∈ `values`, and (when `appliesTo = 'bookingCompany'`) its company equals `company` or is shared.
  `company` is the booking owner's company (null for a shared owner), resolved by the definer, never an argument from
  the client. One SQL statement per driver entity; `booking_blocked_members` evaluates drivers set-based for all
  members (one `EXISTS … = ANY(record_ids)`).
- **The availability gate (A4).** `block_feature` in `booking_availability` is today "some active operation has
  `resourceBlocks`" (`0090:1013-1014`), and `blocked`/`conflict` are returned only when it is true (`:1035-1036`,
  `:1065-1072`). M1 widens it to "`resourceBlocks` or `memberBlocks` or `blockDrivers`". Without this a business that
  declares only a driver rule would see no flag in the picker. Control C8.
- **The window read (A4b).** `north_star_internal.booking_window_blocked` (0110:8-19) calls `booking_eval_block` only
  for shared types and reads the status column itself for a company-owned type (`:12-18`); its caller resolves the
  operand with `booking_block_operand` (0110:120). M1 replaces it so the company-owned branch also asks for drivers
  (it passes the row's company to `booking_eval_block` and keeps the own-column read for the status match). The
  header comment at 0110:7 ("a company-owned record ID only identifies a status within its company") applies to the
  own-status match only: a driver is matched by link, so its company is the `appliesTo` rule's input. Control C9.
- An **unresolvable driver operand** (relation or column absent from the active release, empty domain) yields NULL: a
  named writer raises `booking.invalidResourceBlock`, class and availability treat the member as blocked (X20 rule
  unchanged), and the diary window reads blocked. It never reads "free" (control C10; red: NULL treated as false, as
  `booking_eval_block` does today for an absent operand, `0090:24`, which is for "no rule declared", a different case:
  the code distinguishes "no operand" from "operand present but unresolvable").
- **What the flag reveals.** `blocked`/`conflict` keep their shape. A new optional `blockedBy:
  [{driverTypeLabel, stateLabel}]` (release labels, never record identities) feeds the picker's reason, and is
  returned **only for drivers of the viewer's own company or shared drivers**; a driver of another company appears as
  one generic entry "out of service" with no labels ("a company never sees another company's data", A10). The
  availability output grows, so the query reader floor is named (below).
- **The order page (A6, OR-3; conflict with BOOKING-SLOT-UI-1 named in §13).** The order page reads
  `platform.booking_owner_live`, not `booking_owner_usage`, which BOOKING-SLOT-UI-1 keeps byte-identical. M1 adds
  optional `blocked` and `conflict` to each live booking **only when the person's resource read grant resolves the
  unit** (`booking_live_resource` returns non-null — the same grant that decides whether `resourceId` is returned).
  Without that grant the keys are absent and the page says "Whether this unit is still available can't be shown to
  you." (the page's existing "unavailable, never null" rule, its T3). The flag is a bare "can no longer be served":
  no driver type, no state, no company, and the full-mode usage answer is untouched. The owner permission check
  (`booking_usage_owner`, two permissions on the owner record, `0059:1052-1054`) does not check the resource, which is
  why the grant check is added here. Control C7.
- **Reader floors (rung numbers provisional; 86-99 are reserved, 89 and 90 are BOOKING-SLOT-UI-1's).** The new binding
  keys raise the operation-catalog reader: `BOOKING_BLOCK_DRIVER_OPERATION_READER` = **provisional 100** (operation
  family). The availability and live-answer output grow, so the query reader floor
  `BOOKING_BLOCK_DRIVER_QUERY_READER` (beside `BOOKING_RESOURCE_BLOCK_QUERY_READER`,
  `packages/canonical-model/src/reader-rungs.ts:59,63`) is **provisional 101**, because the registry refuses one rung
  in two families; `scripts/renumber-rungs.mjs` renumbers both at merge. Activation is gated by
  `booking_activation_reader` (`0090:1123-1142`).

### 5.4 Refuse the move (slice 3, `whenBooked: 'refuse'`) — resolved (A1, A2, A3)

**Which writes `refuse` covers (A2, OR-4).** `refuse` is admitted only where the design can hook every way into a
blocking state. Every way, and what happens:

| Way into a blocking state | Under `flag` | Under `refuse` |
| --- | --- | --- |
| Lifecycle move by the generic transition writer (`transitionRecordState`, interp:5998) | flags | **refused** (§5.4 order below) |
| Move by a capability writer (the six in the census: `purchasing-order-lifecycle.ts:173`, `fulfillment-lifecycle.ts:710`, `settlement-capability-executor.ts:1621,1679`, `document-stock.ts:365`, `open-item-capability-executor.ts:816`) | flags | `refuse` is **not offered** when the driver entity's state field has any capability writer (checked against the census in `test/architecture/record-state-writers.test.ts`) |
| Ordinary edit of a required enum on the driver | flags | `refuse` **not offered** for an enum driver (an edit is never a move; no hook is placed on edits) |
| Driver created already in a blocking state | flags | `refuse` **not offered** when the machine's initial state is a chosen blocking state |
| Relink: the driver's link edited from U-3 to U-4 while it is in a blocking state | flags | **flags, not refused**; the preview sentence says so |
| Restore (unarchive) of a driver in a blocking state | flags | **flags, not refused**; the preview sentence says so |

So the owner is never promised more than is hooked. Hooking relink and restore would need the generic update and
archive writers to call the same function in the same order; that is a possible later slice (D6), not a silent gap.

**The order (A1, OR-5).** The first draft hung the call on `assertRecordStateMove`. The code does not allow that:
`transitionRecordState` runs its `UPDATE` (interp:6021-6032) and only then calls `assertRecordStateMove` (interp:6037),
despite that file's header comment (`record-state-move.ts:6-7`, "under the record's row lock, immediately before its
UPDATE"; fixed in slice 3). A diary lock taken there comes **after** the driver row, the reverse of the booking
writer's order (diaries first, then endpoint rows: `booking_apply`; X20 "Lock order": "Taking diaries from a
status-row trigger would invert the writer's order"). Deadlock case: RO-17 itself books U-3 (owner = the driver
record, resource = U-3). A clerk presses Hold on RO-17 (U-3's diary locked, waiting for the RO-17 row as an endpoint)
while the workshop moves RO-17 to In repair (RO-17 row locked, waiting for U-3's diary).

Amended order, in `transitionRecordState`, only for an entity that is the driver of an active `refuse` rule (a catalog
lookup; every other move is unchanged and takes no booking lock):

1. Read the driver's link and the rule without a lock.
2. If the target state is a blocking value of the rule and the source state is not: take the diary locks **before the
   UPDATE** with one sorted statement (as `lock_record_allocations`, `0050:563-574`, which the archive path calls
   before it locks the record, interp:2363): the unit's diary, the diaries of every class the unit is a member of, and
   the diaries of claims the driver record owns (`lock_record_allocations(driverEntity, recordId)` already does the
   last), all `ORDER BY resource_key FOR UPDATE`, registering the unit's diary when absent as the booking writer does.
   This is the booking writer's order, so there is no inversion.
3. The ordinary `UPDATE` takes the driver row (with its `expectedRevision` check).
4. `assertRecordStateMove` then calls `platform.booking_require_driver_move(driver_entity text, driver_id uuid,
   state_field text, to_state text)` (A12 i): it takes **no** tenant, environment, release, time or company argument.
   Tenant and environment come from `north_star_internal.trusted_tenant_id()` / `trusted_environment_id()` (as
   0050:568); the release from the active pointer; "now" from `booking_now()` and the diary's `decision_floor`
   (`greatest(booking_now(), d.decision_floor)`, as the 0090 trigger); it is `SECURITY DEFINER`, revoked from public,
   granted to the runtime role. It **rechecks the link** read in step 1: if it changed, `40001` and the move retries.
5. It refuses (`booking.blockOverlapsBookings`) when, for the unit, a **planned** claim (`hold` not expired, or
   `confirmed`) has an occupied interval reaching past now — **or, under A3, when the unit becoming blocked raises the
   deficiency of any class it belongs to** (below). `inUse` possession never refuses (§8.1).

Under `flag` the move takes no booking lock at all.

**Class reservations (A3, OR-6).** An anonymous class promise sits on the class diary, not the unit. Under `refuse`
the move is also refused when removing the unit from the class increases the class's deficiency over the window of any
future class claim: the same test X20 uses for a class confirm ("refuse an anonymous confirm if it increases
deficiency against the same class without the claim"), computed with the existing class-before function using
`blocked_units ∪ {unit}` versus `blocked_units` (`0090:408-409` already passes a blocked set into it). Example (the
walkthrough's S11 shape): Equipment type has two units and two anonymous reservations for Thursday; RO-17 moving U-3
to In repair is refused, because one customer would be short. Under `flag` the same move is accepted and the class
reads a computed shortfall. The preview sentence says "bookings or class reservations".

**Slice 3 is unblocked by this design**, with two build-time checks recorded as slice 3's first commit: the class-before
function accepts a hypothetical blocked set without change (else the writer adds a parameter and reports it), and
`transitionRecordState` has no other `UPDATE` that precedes a driver lookup (the census test). If either fails, slice 3
stops and reports; it does not improvise.

## 6. Refusals, with exact sentences

All sentences are plain; none shows a raw ID (A12 iii). "Remove" is used, never "Retire".

**Customize** (new code `CUSTOMIZE_RESOURCE_BLOCK_DRIVER_CONFLICT`, so the drafting agent can tell it from
`CUSTOMIZE_BOOKING_RULE_CONFLICT`, `apply/booking-rule.ts:12`; three registrations: `apply/shared.ts:13-33` union,
`authoring-rules.ts:15-31` rule sentence, `customization-service.ts` repairable list, as `BOOKING-SLOT.md` §4; the
writer opens these three files first, they were not read by the design read):

| Cause | Sentence |
| --- | --- |
| no bookable target | "Choose a record type that is booked by unit or by class before choosing what blocks it." |
| relation not offered | "Choose a link from another record type to {Resource}." |
| field not offered | "Choose {Driver}'s status or a required choice field on it." |
| value not offered | "Choose values that {Field} can have." |
| every value chosen | "Leave at least one state of {Driver} that does not block {Resource}, such as Done; otherwise {Resource} could never be booked again once a {Driver} exists." |
| a state with no way out (A7) | "{State} has no way out, so {Resource} would stay blocked until that {Driver} is archived. Choose a state that can move on to a state that does not block, or leave {State} out." |
| driver = resource | "A record type cannot block itself through its own link; use a block on its own status instead." |
| already declared | "{Driver} already blocks {Resource} through {Link}. Remove that rule first to change it." |
| `refuse` before slice 3 | "Refusing the move is not available yet; choose to flag the bookings instead." |
| `refuse` on an enum, capability-moved or initially-blocking driver (A2) | "Refusing is only possible when {Driver}'s status changes by its own moves and a new {Driver} does not start in a blocking state. Choose to flag the bookings instead." |
| remove a dependency | "{Field} decides when {Resource} is blocked. Remove that block rule first." |
| remove the anchor | "The role “{role}” carries the rule that blocks {Resource}. Remove that rule first, or let the assistant move it to another role." |

**`declareResourceBlock` glue (slice 1)** keeps today's two drafter sentences (`booking-rules.ts:384,390`) and adds,
when the only matching field is optional: "{Field} can be left empty, so it cannot decide whether {Resource} is down.
Make it required, or use {Resource}'s status." (stated cause, not the generic "Unavailable ID").

**Runtime** (web sentences live in `apps/web/src/booking-task.ts` `BOOKING_REFUSALS` with `returnsToEntry` marks, as
BOOKING-SLOT-UI-1 does, **not** in `message-catalog.ts` — ADR-0048 forbids interpolated catalog sentences; codes are
stable):

| Code | Sentence |
| --- | --- |
| `booking.resourceBlocked` (own status, existing) | "{Unit} is marked {state} and cannot be booked." (`BOOKING-SLOT-UI.md:300`) |
| `booking.resourceBlocked` with a same-company driver | "{Unit} is out of service while a {Driver} is {State}, so it cannot be booked." |
| `booking.resourceBlocked`, other company's driver | "{Unit} is out of service, so it cannot be booked." |
| `booking.invalidResourceBlock` (existing) | "{Unit}'s availability cannot be checked right now; ask an administrator to republish the setup." |
| `booking.blockOverlapsBookings` (new, slice 3) | "{Unit} has bookings or class reservations that this move would put out of service. Move or cancel them first, then try again." |

Flag (not a refusal): on the order page, per booking, "{Unit} is now out of service. Choose another unit or cancel this
booking." On the driver's move result under `flag`: "{Unit} has bookings that overlap; their owners now see a warning."
(no count, no owner identities — X20 privacy rule).

## 7. Migrations (provisional; the orchestrator assigns numbers)

BOOKING-SLOT-UI-1 holds `0128_booking_owner_live.sql`. These are renumbered at merge and **must land after** it
because M1 replaces `booking_owner_live`.

- **M1 (slice 1+2, provisional `0129_booking_block_drivers.sql`, Critical):** replace `booking_block_operand`,
  `booking_eval_block`, `booking_blocked_members` (class `memberBlocks`, `blockDrivers`, company), `north_star_internal.
  booking_availability` (widened gate, `blockedBy`), `north_star_internal.booking_window_blocked` (0110),
  `platform.booking_owner_live` (A6), `booking_activation_reader` (rungs 100, 101). Slice 1 ships the `memberBlocks`
  half; slice 2 the drivers half (two migrations if the slices land apart).
- **M2 (slice 3, provisional `0130_booking_driver_move.sql`, Critical):** `platform.booking_require_driver_move` (A12 i)
  and its lock helper, granted to the runtime role. No table changes anywhere; pre-tenant (ADR-0066), so no
  transition is built. A unit-side history (D6) would be the first new table; it is not part of this design.

## 8. Edge cases

1. **Block while the unit is out on rent.** U-3 is `inUse` on RO-A and breaks on site. The move to In repair is
   accepted under both policies (possession is a fact; `refuse` counts only planned claims). RO-A's return stays
   available (X20: return, pause, correct actuals are never blocked); an extension or a later end is refused
   (`changeInterval` adds future interval). Later bookings flag or, under `refuse`, count as planned claims only when
   they have not started.
2. **Overlapping blocks.** Own status Down and RO-17 and RO-18: OR. Clearing one leaves the others; U-3 is bookable
   only when none match. Control C1.
3. **Repair cancelled, archived or relinked.** Cancelled is not a blocking value → unblocked. An archived driver is
   ignored (`archived_at IS NULL`, as 0090:27) → unblocked; archive is an explicit, audited act (D7). A driver relinked
   from U-3 to U-4 moves the block with the next decision, and under `refuse` is not refused (§5.4). All read live;
   nothing to undo. Each of Done, Cancelled and archive makes the next hold succeed (control C12).
4. **Two companies (A10, OR-9).** The rule's `appliesTo` is `anyCompany` (default: the machine is physically down
   whoever repairs it) or `bookingCompany` (only drivers of the booking's company or shared drivers block). The
   evaluation is inside the definer function with trusted tenant and environment; it reveals only `blocked` and, for a
   driver of the viewer's own company or a shared driver, type and state labels; another company's driver shows as
   "out of service" with no label, driver record or company, and only after the availability read's existing Q0/Q2
   grant checks on the unit (0090:1022-1023, 1062-1063). A reader without the unit's grant sees nothing new.
   **Not verified by the design read or by this lane:** whether a company-B record can link a company-A unit ("the
   relation's existing scope rule, unchanged"). Slice 2's first commit proves it with a test (C5 now includes
   company); if a cross-company link is possible, `anyCompany` lets company B take company A's unit out of service,
   which is the intended physical meaning, and the label rule above is what keeps A's view of B's record hidden.
   Company A's planner can therefore see that a unit is out of service but not why and cannot lift it: D3.
5. **Class booking vs named unit.** Named: the hold is refused (`booking.resourceBlocked`). Class: the member is
   omitted from the solver and the picker; an anonymous class promise that becomes infeasible reads as a computed
   shortfall (X20) under `flag` and the move is refused under `refuse` (A3); a class confirm that increases deficiency
   is refused (X20 writer table). An already-picked member keeps its pin and reads as a conflict until reassigned.
6. **Hold racing a move.** Under `flag`, a hold can commit on a snapshot taken just before the move commits; both
   commit and the hold then reads as a conflict from live rows exactly as a booking made the day before. This is not
   a stored "blocked at hold time", so there is nothing to mutate-test (A8); the claim is covered by the live-read
   controls C2 and C7. Under `refuse`, the diary lock serializes them: whichever is second sees the other (C6).
   **The hard stop is real:** confirm and hand-over on a blocked unit are refused by the writer (the 0090 trigger,
   `booking_guard_fixed_unit` calls `booking_require_unblocked` for hold→confirmed and →inUse), so the worst case under
   `flag` is a refused hand-over on the day, never a broken unit sent out.
7. **Dated repair.** A driver blocks from the move until the move out, with no dates; "the repair is booked for next
   Tuesday" is a dated outage (`recordOutage`, G19), not this rule. D1.
8. **Removal and replay.** Removing a driver unblocks from the next decision. Replay of an older claim uses the active
   release's operands (0090 header comment), as today.
9. **Unknown or unresolvable (A10 ii).** A driver row whose field holds a value outside the field's domain counts as
   matching, and an unresolvable operand also blocks; **both block, neither is ever read as free.** An unresolvable
   operand is a release fault and its way out is republishing the setup (the sentence above); an unknown stored value
   can appear only after a storage fault, and its way out is correcting the record (edit or archive it). Neither is
   possible to cause from the screens, so neither can leave a unit blocked with no administrator path.
10. **Multi-unit repair (A10 iv).** One rule per link, one hop only. A Repair order whose units sit on its **line
    table** cannot drive a block, because line tables have no list (`apply/link.ts:241-245`) and offers need a Q0 list
    (§5.2). That is the usual shape for multi-unit repair, fabrication and rental orders. D8.

## 9. One-way doors (recommendation first; owner accepts recommendations)

Plain-words recommendations; each is an orchestrator ruling unless marked open.

| # | Door (what is hard to undo) | Recommendation, in plain words |
| --- | --- | --- |
| D1 | A block is a **state** (no dates) or a dated interval taken from the driver | **State.** It matches "in repair now" and "back when Done". Dated repairs are separate outages (G19) and a later piece can feed them. |
| D2 | Default when a unit already has bookings | **Flag.** Existing bookings stay and show a warning on the unit and on the order if someone opens it; nobody is notified, and the hand-over on the day is refused, never a broken unit sent out. "Refuse the move" is per rule from slice 3. Refusing by default would make a breakdown on site impossible to record. |
| D3 | Whose repair blocks the unit | **A choice on the rule, default "any company"** (A10). The unit is physically down whoever repairs it; other companies see only "out of service", no names, no reason, and cannot lift it. A business that wants only its own repairs to count picks "this company's own repairs". |
| D4 | Binding keys | **Additive optional keys** `memberBlocks` and `blockDrivers` on the existing v1 bindings (strict objects; reader rungs raised) rather than a v2 binding. |
| D5 | What can drive a block | **A lifecycle state or a required choice field** on the driver, values only. Comparisons, dates and two-hop links are out. |
| D6 | **Who put a unit down and who lifted it** (A9) | Today **nowhere on the unit**: move history is recorded only for company-owned types (interp:6045-6064, `if (entity.legalEntity)`, no else), so a shared-type driver, an edited choice field, a relink and an archive leave no move row; someone with edit rights on Repair orders only can re-point RO-17 from U-3 to U-4 and U-3 is bookable at once with no trace on U-3. **Recommendation: build a small append-only unit-availability history (when a unit went out of service, because of which kind of record, who, and when it came back) before the first tenant**, written when a driver's effect starts or ends by move, edit, relink or archive. It is not in slices 1-3, so slice 2 ships a live "out of service because of {Driver} {State}" on the unit and relies on each driver's own history where it has one (company-owned types do). Nothing is lost by waiting while pre-tenant. |
| D7 | **An archived repair unblocks the unit** (A10 i) | **Yes**, archive is an explicit, audited act and a way out; the alternative (an archived driver still blocking) is a unit blocked forever. |
| D8 | **Line-table repairs cannot drive** (A10 iv) | Named limit: a repair order with its units on a line table cannot drive a block (line tables have no list). Planned lift: a later piece lets a header with a line table drive per line, one hop through the line. Until then such a business uses a repair record per unit. |
| D9 | **One rule per link, one hop only** (A10 iv) | Named limit: exactly one driver rule per link, and the driver is the record that holds the link. Two links from Repair order to Equipment need two rules. |
| D10 | In-use possession never refuses (A10 iii) | **Never refuses.** A unit that breaks while rented can always be recorded as in repair; the return stays open. |
| D11 | What `refuse` covers (A2) | **Lifecycle moves only**, and the rule's own sentence says that creating, relinking and restoring flag instead. Hooking those writes is a later piece (§5.4). |
| D12 | Nobody is notified (A10) | Flagging is visible, not announced. Recommendation: a notification to the owner of an overlapping booking is a separate piece after UNIT-DOWN; it needs the notification building block, not this one. |

## 10. Test plan

Silent-harm controls (each one discriminating red, `AGENTS.md` §5). A control that cannot turn red protects nothing
(A8): C2 is kept as a regression and not counted as discriminating, and C3 now exists only under `refuse`.

| # | Claim | Test (file · name) | Red that proves it |
| --- | --- | --- | --- |
| C1 | One finished repair never unblocks a unit another repair still holds | P · `booking-block-drivers.test.ts` · `unit stays down while any driver is in a blocking state` | eval reads the latest driver row instead of EXISTS → hold succeeds |
| C2 | (regression, **not discriminating**) A block never cancels or edits an existing claim | same · `a block leaves confirmed and in-use claims untouched and flags them` | writer that cancels claims (a mutation nobody would write) |
| C3 | Under `refuse`, a hold racing a move is refused or the move is, never both committed | P · `booking-driver-move.test.ts` · `concurrent hold and refused move` (two sessions, barrier) | omit the diary lock → both commit with conflict visible only after |
| C4 | A blocked class member is never picked | P · `booking-block-drivers.test.ts` · `class solver omits a driver-blocked member` | `booking_blocked_members` without drivers → member picked |
| C5 | No crossed tenant, environment or company; `blockedBy` never names another company's record | same · `driver rows of another tenant never block; another company's driver shows no label` | trusted-tenant filter removed → block appears; label carries a foreign type → assertion fails; a cross-company link test (A10) |
| C6 | Under `refuse`, a planned claim refuses the move, possession never does | `booking-driver-move.test.ts` · `refuse counts holds and confirmations, not in-use` | count includes inUse → on-site repair refused |
| C6b | **Deadlock case (A1):** RO-17 owns a hold on U-3 while RO-17 is moved to In repair, both sessions at once | same · `move of a driver that owns a booking on the unit does not deadlock` | diary lock taken after the UPDATE (hook in `assertRecordStateMove`) → one session aborted |
| C6c | **Every way in (A2):** under `refuse`, an enum driver, a capability-moved driver and an initially-blocking driver are not offered; relink and restore are accepted and flag | Customize unit + `booking-driver-move.test.ts` | offer admits an enum driver → test fails |
| C6d | **Class reservations (A3):** two units, two anonymous reservations Thursday, move U-3 to In repair is refused; with one reservation it succeeds | same · `refuse counts the class's deficiency` | class check omitted → move accepted, one customer short |
| C7 | The flag reaches the order page, only where the unit is readable (A6) | P · `booking-slot-ui` live answer · `live answer marks a booking on a down unit; absent without the unit grant` | `conflict` dropped → no flag; flag returned without the resource grant → privacy red |
| C8 | **Driver-only release (A4):** availability returns blocked=true and conflict=true with no own-status rule | P · `booking-block-drivers.test.ts` · `driver-only release flags in availability` | gate left on `resourceBlocks` only → picker shows free |
| C9 | **Company-owned window (A4b):** a company-owned unit with a driver in a blocking state reads blocked in the resource window | same · `window read of a company-owned unit sees a driver` | `booking_window_blocked` left as 0110 → window reads free |
| C10 | **Unresolvable operand blocks (A8):** a driver whose relation column is absent from the release blocks and never allows | same · `unresolvable driver operand blocks` | NULL treated as false → hold succeeds |
| C11 | **Losing the anchor never frees a unit (A8, A11 iii):** removing the slot or class that carries the rule is refused; if it ever applied the unit would read as unprotected | Customize unit + P | anchor guard absent → rule vanishes, unit bookable |
| C12 | **Way out (A7):** a lifecycle with a terminal blocking state is refused at declare time; Done, Cancelled and archive each make the next hold succeed | Customize unit + P · `every way out makes the unit bookable` | no reachability check → declaration accepted; archive ignored → hold refused |
| C13 | **State domain (A12 ii):** the status column carries its option domain; empty domain refuses the declaration | Customize unit | domain check dropped → every unit blocked at runtime |

Ordinary tests: Customize unit tests for offers, every refusal sentence (§6), declaration and removal round-trip,
rename invariance (labels changed, behaviour equal); the discovery walkthrough flips S12b and adds **S12c** (repair order
drives the block), with the Repair order created with a link to Equipment and a lifecycle; drafter golden (§5.2);
the picker shows "Down" with the reason once a picker exists (§13).

## 11. Slices

| # | Slice | Delivers | Test it yourself (under ten minutes) | Needs first |
| --- | --- | --- | --- | --- |
| 1 | **Down blocks** | G1-G5, `memberBlocks`, M1 first half, anchor-removal guard for slots **and class operations**, discovery probes R1-R5 then S12b flips | Mark U-3 Status = Down; Hold U-3 is refused with the sentence (or the class does not offer U-3); set Ready; Hold succeeds. | anchor-removal guard (hard, A11 iii); BOOKING-SLOT-UI-1 merged (the Hold button and the refusal sentences are its) |
| 2 | **Repair drives it** | `declareResourceBlockDriver` (`flag` only), M1 second half (incl. gate, window, live answer), `blockedBy`, order-page flag, drafter, C1, C4, C5, C7-C13, S12c | Ask the assistant "equipment in repair can't be rented"; publish; move RO-17 to In repair; U-3 shows Down; a Thursday booking on U-3 shows the warning on its order; move RO-17 to Done; U-3 is free. | slice 1; BOOKING-SLOT-UI-1 merged; links on a published record type for any business whose Repair order already exists (A11 i) |
| 3 | **Refuse the move** (unblocked by §5.4) | `whenBooked: 'refuse'` for lifecycle drivers, M2, lock before the UPDATE, C3, C6, C6b-C6d | Switch the rule to refuse; moving RO-17 to In repair is refused while U-3 has Thursday's booking or a class reservation depends on it; cancel it; the move succeeds. | slice 2 on main |

**Order.** All three mount booking and serialize with BOOKING-SLOT slice 2 and BOOKING-SLOT-UI-1
(`booking-slot.ts`, `ai-draft-kinds.ts`, `booking_owner_live`). Slice 3 also touches the move service, shared with X3
guards, and the generic transition writer; no posting-kernel entry.

## 12. The design read, answered by number

| A | Verdict | Where it is folded |
| --- | --- | --- |
| A1 | Lock order was untrue to the code; fixed | §5.4 order: diary lock before the UPDATE; deadlock case C6b |
| A2 | Four other ways in; fixed | §5.4 table, `refuse` only for lifecycle moves, preview sentence, C6c; D11 |
| A3 | Class reservations; fixed | §5.4 "Class reservations", C6d |
| A4 | Availability gate; fixed | §5.3 gate widened, C8, query reader rung 101 |
| A4b | Window read (0110); fixed | §5.3 window, C9, M1 |
| A5 | Class-only member has no availability query; fixed | §3 R5, §5.1 G4 (OR-1) |
| A6 | Order-page flag leaks; fixed | §5.3 order page: live answer, unit grant, bare flag; C7 |
| A7 | Blocked forever; fixed | §5.2 way-out refusal, §6 sentence, C12 |
| A8 | Controls that cannot turn red; fixed | §10 (C2 regression only; C3 refuse only; C8-C11 new) |
| A9 | History; answered | D6, honest "nowhere on the unit today", recommendation |
| A10 | One-way doors; listed | §9 D2, D3, D7-D12; §8.4, §8.9, §8.10 |
| A11 | Dependencies; named | §5.2 prerequisite, §11 "Needs first", §13 |
| A12 | Specification gaps; fixed | §5.4 signature, §5.1 G1/G2, §6 plain sentences, §3 cite, §5.3 function family |

Orchestrator rulings (owner accepts recommendations): OR-1 class member needs no availability query (A5); OR-2 refuse a
blocking state with no way out (A7); OR-3 order-page flag only under the unit's read grant and bare (A6); OR-4 `refuse`
only for lifecycle moves of a driver with no capability writers and a non-blocking initial state (A2); OR-5 diary lock
before the UPDATE in the transition writer (A1); OR-6 refuse also on class deficiency (A3); OR-7 D6 history deferred,
named as a door; OR-8 D8/D9 limits named, not lifted; OR-9 company scope is a declared choice, default any company (A10).

## 13. BOOKING-SLOT-UI-1 (built, under review): conflicts named

Checked against `origin/packet/BOOKING-SLOT-UI-1` (record Status BUILT, migration 0128, reader rungs 89 and 90). It
changes the booking runtime in these ways that touch this design:

1. **Order-page path.** This note's first draft added `blocked`/`conflict` to `booking_owner_usage`. BOOKING-SLOT-UI-1
   keeps that function and `booking.ownerUsage/v1` byte-identical and has the order page read the new
   `platform.booking_owner_live` (`usage: {live: true}`). **Conflict, resolved here:** the flag goes on the live answer
   (§5.3), not on the full usage answer. The live answer's `liveBooking` shape is pinned by
   `test/postgres/booking-slot-ui.test.ts`; the two optional keys are additive, and that test grows with slice 2.
2. **Migration number.** It takes `0128`; M1 was provisionally `0128` and is now `0129`, landing after it because M1
   replaces `booking_owner_live`.
3. **Reader rungs.** It takes 89 and 90 in the surface family; this design uses provisional 100 (operation) and 101
   (query), neither colliding.
4. **Refusal sentences.** It keeps booking sentences in `apps/web/src/booking-task.ts` (`BOOKING_REFUSALS`) because
   ADR-0048 forbids interpolated catalog sentences; §6 follows that rule.
5. **Resource read grant.** It already returns the booking's resource only under the person's own resource read grant
   (`booking_live_resource`); A6 reuses exactly that grant, which is why the flag is absent without it.
6. **`booking-slot.ts`** gains about 490 lines (slot Tasks, `booking.slot/v2`, `<own>_bookings`); G2's added
   selection and `availabilityIntact` must be re-checked after rebase. Also `ai-draft-kinds.ts` (a dated drafter
   exception): slice 2 registers its drafter kind directly and does not rely on that exception.
7. **"The picker shows U-3 Down" in slice 1/2** needs a picker in the UI. BOOKING-SLOT-UI-1's slice 1 is the order
   page's Hold/Confirm/Cancel with the refusal sentence; the Down picker belongs to the UI design's later slice. Slice 1's
   test-it-yourself check above is therefore the refused Hold, not the picker.
