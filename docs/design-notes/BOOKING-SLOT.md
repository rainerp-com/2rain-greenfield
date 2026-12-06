# BOOKING-SLOT · Declare a bookable resource and a named-unit slot in Customize

**Status: DESIGNED (2026-12-06, cloud lane, no product code).** Base `origin/main` `ec5e1a62`.
Inputs: audit `RENTAL-CUSTOMIZE-GAPS.md` rows S11-S14, S31 and build items 3, 4, 6a (branch
`audit/rental-customize`); `packages/canonical-model/src/booking.ts`, `booking-binding-schema.ts`;
`packages/customization/src/booking-class.ts`, `booking-rules.ts`; `docs/design-notes/X17-DISPATCH.md`;
records `BOOKING-1`, `G19-CLASS-RESERVATION`, `X20-RESOURCE-BLOCKED`. Owner ruling 2026-12-06: the rental
walkthrough is authored **through Customize**, and every member serves all five businesses.

## 1. The gap in one paragraph

Booking has had named-unit commitments since BOOKING-1 slice 1a, and a Customize member for **class**
reservations since G19 slice 2. No member writes a **named-unit** slot. Every test that holds a named unit
hand-writes the operations into authored JSON: `test/helpers/booking-rule-fixture.ts:104-150` (Visit →
Equipment, hold/confirm/cancel), `test/helpers/dispatch-definition.ts:207-265` (one slot per position, five
businesses) and `test/helpers/booking-release.ts:105-222` (fulfilment binding, availability query). Because
no member creates the operations, `declareResourceBlock` offers nothing for a named-unit resource
(`booking-rules.ts:176-216` only offers resources that already have booking operations **and** an
availability query), which is why "a unit marked Down cannot be booked" (audit S12b) is refused with
`Choose an offered resource with the requested rule state.` These fixtures are the oracle: the members
below must compile to exactly their shape.

## 2. The five businesses, one shape

| Business | Owner (company-owned) | Bookable resources (named units) | Fulfilment |
| --- | --- | --- | --- |
| Rental + repair | Rental order; Repair job | Equipment unit; Service truck; Technician (party Worker) | order: tracked (possession bills); repair: scheduled |
| Fabrication | Machining run | Mill; Fixture; Machinist | scheduled |
| Distribution | Customer delivery | Forklift; Box truck; Picker/driver | scheduled |
| Logistics | Pickup | Tractor; Trailer; Driver | scheduled (tracked for trailer hire) |
| Handyman | Service visit | Van; Lift; Installer ×2 (two slots, one type) | scheduled |

Nothing below names a business. IDs are derived from tenant-chosen record types and a tenant-chosen role key,
so renaming every type, slot and action produces the same behaviour (X17's rename rule).

## 3. Members (closed, strict)

Three new kinds join `CUSTOMIZATION_PATCH_KINDS`; slices 4 and 5 add two more. Every schema is
`z.strictObject`; every ID is `CanonicalIdSchema`. They follow the G19/X20 pattern exactly: the persisted
member carries a digest `declarationRevision`/`slotRevision`, `choices: null` retires the immediately
preceding declaration with the same revision, and the model never emits a member directly — it drafts a
choice of offered IDs and the drafter converts (rule 10).

### 3.1 `declareBookableResource` (slice 1)

```ts
const resourceChoices = z.strictObject({
  resource: z.strictObject({ entityId: id, queryId: id, readPermission: id }), // offered Q0 get + its read
  availability: z.strictObject({ queryId: id, permissionId: id, metricId: id }), // derived, minted
  kind: z.literal('unit'),            // pool/class stay out (class = declareBookingClass)
  unit: z.literal('each'), scale: z.literal(0),
  holdSeconds: z.int().min(1).max(86400),
});
export const BookableResourcePatch = z.strictObject({
  kind: z.literal('declareBookableResource'),
  resourceEntity: id,
  declarationRevision: id,            // ns:revision.br_<sha256(['booking.resource/v1', choices])>
  choices: resourceChoices.nullable(),
});
```

**Apply** (new `packages/customization/src/bookable-resource.ts`, dispatched from `apply.ts`):
1. Mint permission `ns:permission.<resourceLocal>_availability` — a copy of `resource.readPermission`
   (action `read`, same resource) under the new ID. It must differ from the resource's own read
   (`booking-release.ts` fault `sharedPermission` is a compile refusal).
2. Mint the Q2 availability get `ns:query.<resourceLocal>_availability` over the offered Q0 get, selections
   copied with IDs `ns:selection.<resourceLocal>_avail_<i>`, `readModel` = availability capability/binding,
   `queries.resource` = the offered get, `resultFields.availability` = `ns:metric.<resourceLocal>_availability`.
   This is byte-for-byte `booking-rule-fixture.ts:174-203`.
3. Add or verify capability requirements `BOOKING_CAPABILITY` (`appendFact`) and
   `BOOKING_AVAILABILITY_CAPABILITY` (`read`), refusing an incompatible existing row exactly as
   `booking-class.ts:267-288` does.
4. Write no operation. A declaration without a slot is inert (no reader floor moves; §6).

### 3.2 `declareBookingSlot` (slice 1, widened in slice 2)

```ts
const verbs = ['hold', 'confirm', 'cancel'] as const;                 // slice 1
const verbs2 = [...verbs, 'changeInterval', 'start', 'return'] as const; // slice 2
const slotChoices = z.strictObject({
  owner: z.strictObject({ entityId: id, queryId: id, readPermission: id, writePermission: id }),
  resource: z.strictObject({ entityId: id, declarationRevision: id, readPermission: id }),
  role: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/u),    // 'equipment', 'truck', 'installer_2'
  roleLabel: z.string().trim().min(1).max(120),
  fulfilment: z.literal('scheduled'),                   // slice 2: z.enum(['scheduled','tracked'])
  maxBackdateDays: z.literal(0),                        // slice 2: z.int().min(0).max(31)
  operationIds: z.record(z.enum(verbs), id),            // derived; every verb present
  steward: z.strictObject({ permissionId: id, maxCorrectionAgeDays: z.int().min(0).max(90) })
    .nullable(),                                        // slice 2, tracked only
});
export const BookingSlotPatch = z.strictObject({
  kind: z.literal('declareBookingSlot'),
  slotId: id,                       // ns:slot.<ownerLocal>_<role>
  slotRevision: id,                 // ns:revision.bs_<sha256(['booking.slot/v1', slotId, choices])>
  choices: slotChoices.nullable(),
});
```

**Derived IDs.** `slotId = ns:slot.<ownerLocal>_<role>` (the fixture's `slot.custom_visit_equipment` is
`role: 'equipment'` on Visit). `operationIds[verb] = ns:operation.<ownerLocal>_<role>_<verb>`. The steward
permission is `ns:permission.<ownerLocal>_booking_steward` (action `transition`, resource = owner), minted once
per owner and reused by later tracked slots.

**Apply** pushes one `operationDefinition` per verb, each exactly the fixture body:
`tier: 'o1'`, `module` = owner entity's module, `permission` = `owner.writePermission`, `readBack` =
`owner.queryId`, `confirmation: 'none'` for hold and `'humanRequired'` otherwise, `precondition`
`booleanPredicate true`, `effect` = registered `BOOKING_CAPABILITY`, `label` = `<Verb> <roleLabel>`, and

```ts
booking: { bindingVersion: 'booking.commitment/v1' /* start|return: 'booking.fulfilment/v1' */,
  operation: verb, slotId, slotRevision, declarationRevision: resource.declarationRevision,
  ownerEntity, resourceEntity, ownerReadPermission, resourceReadPermission,
  kind: 'unit', fulfilmentMode, holdSeconds /* from the resource declaration */,
  maxBackdateDays, unit: 'each', scale: 0,
  /* fulfilment only: */ stewardPermission, maxCorrectionAgeDays,
  /* if the resource already carries a block: */ resourceBlocks }
```

`declarationRevision` carries the resource's `[resourceEntity, kind, unit, scale, holdSeconds]` and
`slotRevision` carries `[ownerEntity, slotId, fulfilmentMode, maxBackdateDays]` — exactly the two config keys
`bookingDeclarationProblem` checks for consistency (`booking.ts:673-689`). That is why the resource and the
slot are two members: several owners' slots share one resource declaration and one diary.

Start and Return (slice 2) bind `booking.fulfilment/v1` with `operation` permission = owner write and
`stewardPermission` = the minted transition permission; the compiler requires the two to differ for
start/return (`booking.ts:607-630`) and requires `fulfilmentMode: 'tracked'`-only commands to have a tracked
slot (the writer raises `booking.invalidState` otherwise, `0059_booking_fulfilment.sql:431`). Swap,
pause/resume, no-show, correctActuals and recordExisting stay out (steward recovery, a later member).

### 3.3 `declareResourceBlock` for these resources (slice 2, audit S12b)

No schema change. Once a slot exists, `bookingRuleTargets` offers the resource (it has a booking operation and
the availability query from §3.1, which selects every required choice field because it copies the Q0 get).
Two edits make it correct, not just reachable:
1. **A new slot inherits an active block.** Runtime resolves the predicate per resource entity from any
   active operation (`0090_booking_resource_blocks.sql:7-10`), so blocking is already per resource. The slot
   apply copies an existing `resourceBlocks` onto its operations so the catalog stays self-describing and the
   compiler's one-signature rule (`booking.ts:445-470`) holds.
2. **Retiring the slot that anchors a block or eligibility rule is refused** (it would silently drop the
   predicate for every slot of that resource). The refusal names the rule's `declarationRevision`. The drafter
   emits retire-rule → retire-slot → re-declare-rule on a surviving slot in one change set.

### 3.4 `declareBookingSet` (slice 4 = X17 slice 4b)

```ts
export const BookingSetPatch = z.strictObject({
  kind: z.literal('declareBookingSet'),
  setId: id,                     // ns:set.<ownerLocal>_<setKey>
  setRevision: id,               // ns:revision.set_<sha256(['booking.exactSet/v1', setId, choices])>
  choices: z.strictObject({
    ownerEntity: id,
    slots: z.array(id).min(2).max(20),                // ordered, distinct, all on ownerEntity
    operationIds: z.record(z.enum(['hold','confirm','cancel']), id), // ns:operation.<ownerLocal>_<setKey>_set_<verb>
    permissions: z.record(z.enum(['hold','confirm','cancel']), id),  // minted, one per verb
    usageQueryId: id,                                  // minted owner-usage Q2 (or an offered one)
  }).nullable(),
});
```

Apply writes the three `booking.exactSet/v1` roots exactly as `dispatch-definition.ts:346-443`
(`exactSetDefinition`): root terms copied from slot 0's member operation, `memberOperations[i]` = slot `i`'s
operation for the same verb, `availabilityQueries[i]` = slot `i`'s resource availability query,
`confirmation: 'humanRequired'`, a distinct minted `update` permission per verb (the compiler refuses one
permission granting two verbs, `booking.ts:529-540`). It mints the owner booking-detail permission and the
owner-usage Q2 when absent. Refusals (apply-time, with the ID): fewer than 2 or more than 20 slots, a duplicate,
a slot on another owner type, a non-unit or class slot, a retired slot, owner not `entityOwned`. One set is one
patch, so a 20-position set fits any change set; its 20 slots and their resources need two change sets of at
most 16 (`MAX_CUSTOMIZATION_CHANGE_PATCHES`), published first.

### 3.5 `addCalendarResourceRowsRevision` (slice 5 = X17 slice 4a)

A revision member on the `addCalendarViewRevision` pattern (`revisionId`, `predecessor`, `resultDigest`) that
writes `calendarResourceRows` (`resource-timeline-schema.ts`) on a contextual Calendar surface: owner
collection (entity, list/get, title, ≤ 3 facts) plus either one related interval or 1-20 `bookingSlot`
sources chosen **by slot ID**. The builder resolves each source from the slot's operations and the resource's
declaration, and mints per (owner, resource) the window Q2 `ns:query.<resourceLocal>_<ownerLocal>_diary`
(window capability, `resource`/`resourceGet`/`owner`/`detail` queries, `dispatch-definition.ts:186-205`)
and the owner booking-detail get. Refuses a slot whose owner is not the view's entity, a retired slot, a
company-owned view over a shared owner, and more than 20 sources. The membership filter (My jobs) is audit
item 6(b), not this packet.

## 4. Refusals (exact codes; message = the blocking stable ID, as G19/X20)

| Code | When |
| --- | --- |
| `CUSTOMIZE_BOOKABLE_RESOURCE_CONFLICT` | revision mismatch; already declared; entity not offered (no plain Q0 get with an active read); query/permission not the offered pair; entity is a booking class (has `booking.class/v1` operations or an active `declareBookingClass`); minted ID already exists; incompatible capability row; retire of a declaration that has an active slot |
| `CUSTOMIZE_BOOKING_SLOT_CONFLICT` | revision mismatch; slotId already declared, or re-declared after retirement (choose a new role); derived slot/operation ID mismatch; owner not offered (Q0 get + update permission) or not `companyOwnership: 'entityOwned'`; resource has no active `declareBookableResource` with that revision; owner = resource; `tracked` without steward or steward with `scheduled`; retire of a slot whose operation anchors a block/eligibility rule or is a set member |
| `CUSTOMIZE_BOOKING_SET_CONFLICT` | §3.4 list; retire of a set is always allowed (bookings keep their stored binding) |
| `CUSTOMIZE_BOOKING_CLASS_CONFLICT` (existing) | bridge edit: `declareBookingClass` also refuses an entity with an active `declareBookableResource` |

Parse of an unknown kind stays `unsupported` (the audit's S13/S14 assertions flip when the kind lands).

## 5. Upgrade, replay and rollback with live bookings

- **Replay on a new base** re-runs apply against the base's offers. A relabel passes (labels are not in any
  revision). A broken contract (owner get or permission retired, resource read changed, module changed) refuses
  with that ID; the prior release keeps serving (the existing replay path). Retired members replay by identity
  only (`retiredBookingClasses` pattern: `retiredBookingSlots`, `retiredBookableResources`).
- **Immutability.** A declared slot cannot be changed in place: different choices make a different
  `slotRevision`, and a live booking pins its slot revision. Change = retire + new role key.
- **Retire** keeps the recovery verbs: `cancel` (and `return` for tracked) stay `active`; `hold`, `confirm`,
  `changeInterval`, `start` become `retired`. A held booking can still be cancelled or expire; a confirmed or
  in-use booking can still be cancelled or returned. Nothing is deleted (no hard-delete paths).
- **Rollback** (activating a release that predates the slot) leaves Booking rows untouched under their stored
  binding. The unit stays occupied: availability and holds through any other slot of the same resource keep
  refusing the overlap (`booking.capacityTaken`), held bookings still expire through the system sweeper, and
  re-activating the later release offers Cancel/Return on the same booking (same `slotId`/`slotRevision`). No
  action is offered while rolled back; that announces itself and is the X17 "authorized recovery" path.
- **Pre-tenant (ADR-0066).** If the planner refuses a release transition, re-baseline; build no transition.

## 6. Reader rungs

No new rung in slices 1-5: the members only author bindings the runtime already reads. The compiled floors
must equal the fixtures': commitment-only catalog → Operation Catalog `BOOKING_OPERATION_READER` (5);
with start/return → `BOOKING_FULFILMENT_READER` (6); availability query → `BOOKING_AVAILABILITY_QUERY_READER`
(8); with a block → 22/11; with eligibility → 23/12; with a set → `BOOKING_EXACT_SET_OPERATION_READER` (44);
the resource-rows view → `BOOKING_TIMELINE_READER` (80) and the window query → 17. A resource declaration with
no slot moves only the query floor to 8. Before the first tenant, the existing owed preceding-binary proofs
(G19 rung 18, X20 22/11) cover these floors; nothing new is owed.

## 7. Grants and company scope

- **Publishing creates no grants and no bookings** (X17). Hold/Confirm/Cancel/ChangeInterval reuse the owner's
  existing update permission, so whoever may edit the rental order may hold its unit — the fixture's contract.
  `narrowPermission` (existing) narrows any of them to a staff role.
- **Minted permissions** are exactly: `<resource>_availability` (read on the resource), and for tracked
  `<owner>_booking_steward` (transition on the owner), plus in slice 4 one update permission per set verb and
  the owner booking-detail read. They surface in `customPermissionBindings` and the preview lists them as
  "grant to …"; none is granted by the member. The member never edits an existing permission's action or
  resource (silent-harm claim C3).
- **Company.** The owner must be `entityOwned`, so every booking's company is the owner record's persisted
  company (the exact-set writer already requires this). A resource may be shared or company-owned; a shared
  truck or worker keeps one diary across companies, and B's hidden booking contributes only anonymous Busy time
  to A (BOOKING-2/X17, unchanged).

## 8. AI drafter entry

Ships in the same slice as each member (the coverage test in `ai-draft-kinds.ts` fails closed otherwise).

```ts
declareBookableResource: { input: z.strictObject({ kind, bookableResource: z.discriminatedUnion('action', [
  z.strictObject({ action: 'declare', entityId: id, queryId: id.optional(), holdSeconds: int.optional() }),
  z.strictObject({ action: 'retire', entityId: id }) ]) }),
  guidance: 'Make a record type bookable by named record: each record has its own diary and can be held for one job at a time. Use declareBookingClass instead when units are interchangeable and assigned later.' },
declareBookingSlot: { input: z.strictObject({ kind, bookingSlot: z.discriminatedUnion('action', [
  z.strictObject({ action: 'declare', ownerEntityId: id, resourceEntityId: id, role: roleKey, roleLabel,
    fulfilment: z.enum(['scheduled','tracked']).optional() }),
  z.strictObject({ action: 'retire', slotId: id }) ]) }),
  guidance: 'Let one owner record book one named resource in a role (a rental order books one unit; a visit books a van and two installers: two slots). Tracked means the business records hand-over and return; scheduled means the booking simply ends. Each role gets Hold, Confirm and Cancel tasks.' },
```

Targets `bookableResourceTargets(source)` and `bookingSlotTargets(source)` join the prompt next to
`bookingClasses` (`ai-draft.ts:335`). Order within one change set: `addRecordType` → `declareBookableResource`
→ `declareBookingSlot` → `declareResourceBlock`. Eval cases `BS01-BS05` (one per business) join
`test/agent/build-eval-cases.ts`; BS01 is "Each rental order books one equipment unit; a unit marked Down
cannot be booked."

## 9. Slices

| # | Slice | Delivers | Flips |
| --- | --- | --- | --- |
| 1 | **Hold a unit** | `declareBookableResource` + `declareBookingSlot` (scheduled; hold/confirm/cancel) + drafter + oracle; `bookingRuleBase` rewritten to call the members | audit S13 (unsupported → accepted) |
| 2 | **Hand over, return, block** | tracked fulfilment (start/return/steward), changeInterval, block inheritance and anchor-retire guard; class bridge | S12b |
| 3 | **All five through Customize** | `dispatchDefinition` builds its slots with the members for all five businesses; served Hold → Confirm per business | — |
| 4 | **X17-4b exact set** | `declareBookingSet` + drafter | S14 |
| 5 | **X17-4a resource rows** | `addCalendarResourceRowsRevision` + drafter | S31 |

Slices 1-3 serialize with audit items 4 and 6 (all mount booking); slices 4 and 5 follow slice 1 and may run
in either order. Slice 1 test it yourself (< 10 min): `node --import tsx --test
test/unit/customization-booking-slot.test.ts`, then in Customize ask "Each rental order books one equipment
unit", activate, open an order, Hold U-7 for tomorrow, Confirm; a second order's Hold of U-7 overlapping says
**No longer available**.

## 10. Acceptance

Tests: **U** = `test/unit/customization-booking-slot.test.ts`, **P** = `test/postgres/booking-slot-customize.test.ts`,
**D** = `test/unit/rental-customize-discovery.test.ts` (on the audit branch; flips when merged),
**E** = `test/unit/customization-ai-draft-gates.test.ts`. Controls exist only for silent-harm claims this packet's code
guards; each mutation kills exactly the named assertion. Rows marked — re-prove guarantees Booking already owns.

| ID | Claim | Test · named assertion | Expected-red control |
| --- | --- | --- | --- |
| A1 | Member output equals the oracle | U · `slot operations equal booking-rule-fixture bytes` (canonical bytes after mapping only the derived revision IDs) | — (oracle; any drift reds it) |
| A2 | Dispatch oracle, five businesses | U · `dispatch slots equal dispatch-definition bytes for <business>` | — |
| A3 | Floors unchanged | U · `compiled floors equal fixture floors` (5/8, then 6, 22/11) | — |
| C1 | A rental order can hold and confirm a unit; a second overlapping hold refuses | P · `second order hold of U-7 is booking.capacityTaken` | — (unit exclusion is Booking's, BOOKING-1 1a; acceptance only) |
| C2 | Booking company = owner's persisted company | U · `shared owner type refused with its entity ID` | Remove the `entityOwned` check → red |
| C3 | No wider grant | U · `permission diff is exactly the minted IDs` (IDs, actions, resources) | Mint the steward as a copy of `update` without changing action → red |
| C4 | A Down unit cannot be held through any slot | P · `hold of Down unit via second slot is booking.resourceBlocked` | — (runtime resolves the predicate per resource, `0090:7-10`; regression only) |
| C5 | Retiring a slot cannot silently drop a block | U · `retire of anchoring slot refused with the rule revision` | Remove the anchor-retire guard → red |
| C6 | Retire keeps recovery | P · `confirmed booking cancellable after slot retirement` | Retire all verbs → red |
| C7 | Rollback does not free the unit | P · `after rollback, hold through other slot still capacityTaken` | — (Booking keeps occupancy under the stored binding; regression only, no new guard) |
| C8 | Replay names a broken contract and keeps serving | U · `replay on base without owner update names it; prior release active` | Skip contract checks on replay → red |
| C9 | No slot re-use after retirement | U · `re-declare of retired slotId refused` | Remove the guard → red |
| C10 | Set covers every declared slot once (slice 4) | U · `set memberOperations equal slots in order` | Builder drops the last slot from `memberOperations` while keeping ≥ 2 → red |
| C11 | Set refuses a mixed owner (slice 4) | U · `slot on another owner type refused` | Remove the owner check → red |
| C12 | 20-position set rolls back with a confirmed booking (slice 4) | P · `rollback keeps the confirmed set occupying all 20 diaries` | Retire cancels on set retirement → red |
| C13 | View rows come only from the view's owner slots (slice 5) | U · `resource rows refuse a slot of another owner` | Remove the owner check → red |
| E1 | Drafter parity | E · `every patch kind has a drafter entry` (existing) and BS01-BS05 draft | — |
| D1 | Audit flips | D · S13 accepted (slice 1), S12b accepted (slice 2), S14 (4), S31 (5) | — |

## 11. Open questions (recommended answers; owner rulings marked)

1. **May a class member type also be a named-unit resource?** *Recommend yes.* G19 already pins units into
   their own diary and the kit writer accepts a class's named unit; the diary key is shared, so double booking
   cannot occur. Test it in slice 2. (Writer's call.)
2. **Must the owner be company-owned?** *Recommend yes* (§7). A shared owner would make the booking company
   ambiguous. **Owner ruling** only if a business needs a cross-company owner record; none of the five does.
3. **Scheduled-only in slice 1?** *Recommend yes.* A tracked slot without Start would turn every confirmed
   rental into a no-show at its start; slice 2 adds tracked with Start/Return together. The rental walkthrough
   re-declares its order slot as tracked in slice 2 (pre-tenant, no data).
4. **Digest revisions vs. the fixtures' readable revision IDs.** *Recommend digests* (detect changed choices on
   replay, as G19/X20). The oracle maps revision IDs only; slot and operation IDs match the fixture literally.
5. **Relabel a role.** *Recommend:* `roleLabel` is in no revision; a later `relabelBookingSlot` is out of scope
   — a new role is the change path until an owner asks.
6. **Default hold time.** *Recommend 900 s* (every fixture). **Owner ruling** if rental wants quote-length holds
   (days); the schema already allows up to 86400 s.
7. **Steward recovery (swap, correctActuals) through Customize.** *Recommend* a later member; the rental
   walkthrough does not need it, and its permission is the same minted steward.
