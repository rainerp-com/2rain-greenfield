# BOOKING-SLOT · Declare a bookable resource and a named-unit slot in Customize

**Status: AMENDED (2026-12-06, round 1, cloud lane, no product code).** Base `origin/main` `ec5e1a62`;
citations re-checked on `origin/main` `034651109`. Round 1 closes design-read findings 1-10 and applies
rulings Q1-Q7 (`docs/execution/reviews/BOOKING-SLOT-design-read.md`); the map is in the packet record.
Inputs: audit `RENTAL-CUSTOMIZE-GAPS.md` rows S11-S14, S31 and build items 3, 4, 6a (branch
`audit/rental-customize`); `packages/canonical-model/src/booking.ts`, `booking-binding-schema.ts`;
`packages/customization/src/booking-class.ts`, `booking-rules.ts`; `docs/design-notes/X17-DISPATCH.md`;
records `BOOKING-1`, `G19-CLASS-RESERVATION`, `X20-RESOURCE-BLOCKED`. Owner ruling 2026-12-06: the rental
walkthrough is authored **through Customize**, and every member serves all five businesses.

## 1. The gap in one paragraph

Booking has had named-unit commitments since BOOKING-1 slice 1a, and a Customize member for **class**
reservations since G19 slice 2. No member writes a **named-unit** slot. Every test that holds a named unit
hand-writes the operations into authored JSON: `test/helpers/booking-rule-fixture.ts:104-150` (Visit →
Equipment, hold/confirm/cancel), `test/helpers/dispatch-definition.ts:203-266` (one slot per position, five
businesses) and `test/helpers/booking-release.ts:105-222` (fulfilment binding, availability query). Because
no member creates the operations, `declareResourceBlock` offers nothing for a named-unit resource
(`booking-rules.ts:176-216` only offers resources that already have booking operations **and** an
availability query), which is why "a unit marked Down cannot be booked" (audit S12b) is refused with
`Choose an offered resource with the requested rule state.` Today's hand-written operations are the oracle,
frozen as golden files before any rewrite (§9, §10).

## 2. The five businesses, one shape

| Business | Owner (company-owned) | Bookable resources (named units) | Fulfilment |
| --- | --- | --- | --- |
| Rental + repair | Rental order; Repair job | Equipment unit; Service truck; Technician (tenant type, or party — §3.6) | order: tracked (possession bills); repair: scheduled |
| Fabrication | Machining run | Mill; Fixture; Machinist | scheduled |
| Distribution | Customer delivery | Forklift; Box truck; Picker/driver | scheduled |
| Logistics | Pickup | Tractor; Trailer; Driver | scheduled (tracked for trailer hire) |
| Handyman | Service visit | Van; Lift; Installer ×2 (two slots, one type) | scheduled |

Nothing below names a business. IDs are derived from record type IDs (never labels) and a tenant-chosen
role key, so renaming every type, slot and action produces the same behaviour (X17's rename rule; tested
in slice 3, C17).

## 3. Members (closed, strict)

Three new kinds join `CUSTOMIZATION_PATCH_KINDS`; slices 4 and 5 add two more. Every schema is
`z.strictObject`; every ID is `CanonicalIdSchema`. They follow the G19/X20 pattern: the persisted
member carries a digest `declarationRevision`/`slotRevision`, `choices: null` retires the immediately
preceding declaration with the same revision, and the model never emits a member directly — it drafts a
choice of offered IDs and the drafter converts (rule 10).

**ID stem (finding 5).** Every minted or derived ID uses `stem(entityId)`: the entity's local part when it
already starts with `custom_` (tenant types keep exactly the fixtures' IDs), otherwise
`custom_booking_<first 24 hex of sha256(canonicalize(entityId))>` — the precedent is `booking-class.ts:72-74`.
The namespace is the entity's own. So a first-party resource such as `northstar.app:entity.party` mints
`northstar.app:permission.custom_booking_<hex>_availability`, which `isTenantId`
(`apply/shared.ts:44-48`) accepts and `customPermissionBindings` (`apply.ts:220-234`) binds. Below,
`<res>` = `stem(resourceEntity)` and `<own>` = `stem(ownerEntity)`.

### 3.1 `declareBookableResource` (slice 1)

```ts
const resourceChoices = z.strictObject({
  resource: z.strictObject({ entityId: id, queryId: id, readPermission: id }), // offered Q0 get + its read
  availability: z.strictObject({ queryId: id, permissionId: id, metricId: id }), // derived from <res>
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

**Apply records the choices and writes nothing to the catalog** (finding 1). The compiler refuses an
availability query whose resource has no active booking operation (`booking.ts:773-781`, `bound.length === 0`
at `:800`), so the query cannot exist before a slot does. Apply checks only: the entity is offered (a plain
Q0 get with an active read), the query/permission is that offered pair, the entity is not a booking class,
the derived availability IDs are not already taken, and the revision matches.

Plain sentence (preview and drafter guidance): **"Declaring a resource on its own changes nothing in the
published app; it becomes bookable when the first role that books it is published."** The resource and its
first slot may therefore sit in different change sets (needed for 20 positions, §3.4).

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
  slotId: id,                       // ns:slot.<own>_<role>
  slotRevision: id,                 // ns:revision.bs_<sha256(['booking.slot/v1', slotId, choices])>
  choices: slotChoices.nullable(),
});
```

**Derived IDs.** `slotId = ns:slot.<own>_<role>` (the fixture's `slot.custom_visit_equipment` is
`role: 'equipment'` on Visit). `operationIds[verb] = ns:operation.<own>_<role>_<verb>`. The steward
permission is `ns:permission.<own>_booking_steward` (action `transition`, resource = owner), minted once
per owner and reused by later tracked slots.

**Apply, first active slot on a resource** mints what §3.1 recorded (finding 1):
1. Permission `<res>_availability` — a copy of `resource.readPermission` (action `read`, same resource)
   under the new ID. It must differ from the resource's own read (`booking-release.ts` fault
   `sharedPermission` is a compile refusal).
2. The Q2 availability get `ns:query.<res>_availability` over the offered Q0 get, selections copied with IDs
   `ns:selection.<res>_avail_<i>`, `readModel` = availability capability/binding, `queries.resource` = the
   offered get, `resultFields.availability` = `ns:metric.<res>_availability` (fixture `:174-203`).
3. Capability requirements `BOOKING_CAPABILITY` (`appendFact`) and `BOOKING_AVAILABILITY_CAPABILITY`
   (`read`), refusing an incompatible existing row as `booking-class.ts:266-288` does.

A later slot on the same resource verifies the minted permission and query are present and unchanged
(refusal otherwise) and writes neither.

**Apply, every slot** pushes one `operationDefinition` per verb: `tier: 'o1'`, `module` = owner entity's
module, `permission` = `owner.writePermission`, `readBack` = `owner.queryId`, `confirmation: 'none'` for hold
and `'humanRequired'` otherwise, `effect` = registered `BOOKING_CAPABILITY`, `label` = `<Verb> <roleLabel>`
(the only key the fixtures lack; no `precondition` is written, as in the fixtures), and

```ts
booking: { bindingVersion: 'booking.commitment/v1' /* start|return: 'booking.fulfilment/v1' */,
  operation: verb, slotId, slotRevision, declarationRevision: resource.declarationRevision,
  ownerEntity, resourceEntity, ownerReadPermission, resourceReadPermission,
  kind: 'unit', fulfilmentMode, holdSeconds /* from the resource declaration */,
  maxBackdateDays, unit: 'each', scale: 0,
  /* fulfilment only: */ stewardPermission, maxCorrectionAgeDays }
```

The slot never writes `resourceBlocks` or `resourceEligibility` (§3.3).

`declarationRevision` carries the resource's `[resourceEntity, kind, unit, scale, holdSeconds]` and
`slotRevision` carries `[ownerEntity, slotId, fulfilmentMode, maxBackdateDays]` — exactly the two config keys
`bookingDeclarationProblem` checks for consistency (`booking.ts:673-687`). That is why the resource and the
slot are two members: several owners' slots share one resource declaration and one diary.

Start and Return (slice 2) bind `booking.fulfilment/v1` with `operation` permission = owner write and
`stewardPermission` = the minted transition permission; the compiler requires the two to differ for
start/return (`booking.ts:607-620`) and requires `fulfilmentMode: 'tracked'`-only commands to have a tracked
slot (the writer raises `booking.invalidState` otherwise, `0059_booking_fulfilment.sql:431`). Swap,
pause/resume, no-show, correctActuals and recordExisting stay out (steward recovery, a later member).

### 3.3 `declareResourceBlock` for these resources (slice 2, audit S12b)

No schema change. Once a slot exists, `bookingRuleTargets` offers the resource (it has a booking operation and
the availability query minted in §3.2, which selects every required choice field because it copies the Q0 get).

1. **A new slot does not copy an existing block** (finding 3). A block is written on one anchor operation
   (`booking-rules.ts:349-361`, `anchors: [op]`; `:499-505`). Runtime resolves the predicate per resource
   from any active operation that carries it (`0090_booking_resource_blocks.sql:7-10`), and the compiler
   only requires the operations that carry it to agree (`booking.ts:445-479`), so a new slot's operations
   are blocked without carrying the key. Copying would break retirement: the drafter takes the first
   operation by ID that carries a block as "current" (`booking-rules.ts:140,184`), builds the retire revision
   from it (`:393-401`), and apply refuses a retire whose revision differs (`:464-467`). C4 stays the
   regression test; C14 ("retire block after second slot") is added.
2. **Retiring the slot that anchors a block or eligibility rule is refused** (it would silently drop the
   predicate for every slot of that resource). The refusal names the rule. The drafter emits retire-rule →
   retire-slot → re-declare-rule on a surviving slot in one change set.

### 3.4 `declareBookingSet` (slice 4 = X17 slice 4b)

```ts
export const BookingSetPatch = z.strictObject({
  kind: z.literal('declareBookingSet'),
  setId: id,                     // ns:set.<own>_<setKey>
  setRevision: id,               // ns:revision.set_<sha256(['booking.exactSet/v1', setId, choices])>
  choices: z.strictObject({
    ownerEntity: id,
    slots: z.array(id).min(2).max(20),                // ordered, distinct, all on ownerEntity
    operationIds: z.record(z.enum(['hold','confirm','cancel']), id), // ns:operation.<own>_<setKey>_set_<verb>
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
owner-usage Q2 when absent. Refusals in §4. One set is one patch, so a 20-position set fits any change set;
its 20 slots and their resources need two change sets of at most 16 (`MAX_CUSTOMIZATION_CHANGE_PATCHES`),
published first — which works because a resource declared without its slot is inert (§3.1).

### 3.5 `addCalendarResourceRowsRevision` (slice 5 = X17 slice 4a)

A revision member on the `addCalendarViewRevision` pattern (`revisionId`, `predecessor`, `resultDigest`) that
writes `calendarResourceRows` (`resource-timeline-schema.ts`) on a contextual Calendar surface: owner
collection (entity, list/get, title, ≤ 3 facts) plus either one related interval or 1-20 `bookingSlot`
sources chosen **by slot ID**. The builder resolves each source from the slot's operations and the resource's
declaration, and mints per (owner, resource) the window Q2 `ns:query.<res>_<own>_diary`
(window capability, `resource`/`resourceGet`/`owner`/`detail` queries, `dispatch-definition.ts:186-199`)
and the owner booking-detail get. Refuses a slot whose owner is not the view's entity, a retired slot, a
company-owned view over a shared owner, and more than 20 sources. The window query needs an **active** hold
(`booking.ts:748-758`), so slice 5 also adds the slot-retire refusal "slot is a source of a resource-rows
view" (§4, C18). The membership filter (My jobs) is audit item 6(b), not this packet.

### 3.6 People as resources (finding 5, Q7)

A named person can be booked two ways. **Plain path:** a tenant "Technician" type, as the dispatch tests
do. **Party path (Q7, accepted for v1):** declare `northstar.app:entity.party` bookable; IDs mint under the
`custom_booking_<hex>` stem (above). **This member cannot limit booking to Workers:** declaring party bookable
makes every party bookable, customers and suppliers included. Narrowing is the eligibility member's job
(`declareResourceEligibility`, a required match between a party field and a field on the work record), not
this member's. Slice 2 carries a party-as-resource test (C16). Not verified in this design: that party has a
plain Q0 get with an active read, so is offered at all; if it is not, C16 asserts the §4 "cannot be made
bookable" sentence instead and the plain path is the answer.

## 4. Refusals — one plain sentence per cause, the ID appended (finding 7)

The message is the sentence with the blocking ID in parentheses at the end, e.g. *"Rental order must
belong to one company to book resources. (northstar.app:entity.custom_rental_order)"*. `{X}` is the record
type's label.

**`CUSTOMIZE_BOOKABLE_RESOURCE_CONFLICT`** (slice 1)
- revision mismatch — "This change was drafted against an older version of {X}; draft it again."
- already declared — "{X} is already bookable."
- not offered — "{X} cannot be made bookable because it has no record page everyone allowed to see it can read."
- query/permission not the offered pair — "Use the record page and read permission offered for {X}."
- entity is a booking class (`booking.class/v1` operations or an active `declareBookingClass`) — "{X} is booked by class; a type is booked either by class or by named record, not both."
- derived ID already taken — "{X} already has an availability list this change did not create."
- incompatible capability row — "This app already declares booking in a way this change cannot reuse."
- retire while a slot on it is active — "Retire every role that books {X} first."

**`CUSTOMIZE_BOOKING_SLOT_CONFLICT`** (slice 1; later rows land with their slice)
- revision mismatch — "This change was drafted against an older version of this role; draft it again."
- slot already declared — "{Owner} already books a “{role}”; choose a new role name."
- re-declared after retirement — "The role name “{role}” was used before on {Owner} and cannot be reused; choose a new one."
- derived slot/operation ID mismatch — "The task names for this role do not match its role name; draft it again."
- owner not offered — "{Owner} cannot book: it needs a record page and an edit permission."
- owner not `entityOwned` — "{Owner} must belong to one company to book resources; types shared by every company cannot."
- resource not declared with that revision — "Make {Resource} bookable first."
- owner = resource — "A record type cannot book itself."
- minted availability changed (later slot) — "{Resource}'s availability list was changed outside this member."
- tracked without steward, or steward with scheduled (slice 2) — "Hand-over and return need their own permission; a scheduled role has none."
- retire of an anchor (slice 2) — "Remove the rule on {Resource} before retiring this role; the rule is attached to it."
- retire of a set member (slice 4) — "This role is part of the set “{set}”; retire the set first."
- retire of a resource-rows source (slice 5) — "The calendar “{view}” shows this role; remove it from the calendar first."

**`CUSTOMIZE_BOOKING_SET_CONFLICT`** (slice 4)
- fewer than 2 or more than 20 slots — "A set books 2 to 20 roles."
- duplicate slot — "Each role appears in a set once."
- slot on another owner type — "Every role in a set belongs to {Owner}."
- non-unit or class slot — "A set books named records only, not classes."
- retired slot — "The role “{role}” is retired and cannot join a set."
- owner not `entityOwned` — as the slot sentence.
- Retire of a set is always allowed (bookings keep their stored binding).

**`CUSTOMIZE_BOOKING_CLASS_CONFLICT`** (existing, bridge edit in slice 2) — "{X} is booked by named
record; a type is booked either by class or by named record, not both."

**Registrations a new code needs** (each in the slice that introduces the code): the
`CustomizationRefusalCode` union (`packages/customization/src/apply/shared.ts:13-33`); a rule sentence in
`AUTHORING_RULES` (`packages/customization/src/authoring-rules.ts:15-31`; the `Record` type is a compile error
until it exists); and the repairable-code list in `packages/postgres-provider/src/customization-service.ts`
(`:3683-3684` today), or the drafting agent cannot retry. Parse of an unknown kind stays `unsupported`.

## 5. Upgrade, replay and rollback with live bookings

**One retirement rule (finding 4).**
- A retired **slot** is replayed **in full** on every apply and replay: its operations are written with
  `hold`, `confirm`, `changeInterval` and `start` as `lifecycle: 'retired'`, and `cancel` and `return` as
  `active`. Its contract checks (owner get and update permission, resource read, module, the minted
  availability pair) run exactly as for an active slot, because Cancel and Return still need them.
  `retiredBookingSlots` only says which slot revisions are retired; it never skips apply (unlike
  `booking-class.ts:243` and `booking-rules.ts:473`, which write nothing on retire).
- A retired **resource declaration** writes nothing in either state (§3.1), so identity replay
  (`retiredBookableResources`) is correct for it. It can be retired only once every slot on it is retired; the
  minted availability pair stays active while any of its operations does (Cancel keeps `bound` non-empty).
- A held booking can still be cancelled or expire; a confirmed or in-use booking can still be cancelled or
  returned. Nothing is deleted (no hard-delete paths).
- Retire refusals: the slot anchors a block or eligibility rule (slice 2), is a set member (slice 4), or is a
  source of a resource-rows view (slice 5, because `booking.ts:748-758` needs an active hold).

**Replay on a new base** re-runs apply against the base's offers. A relabel passes (labels are not in any
revision). A broken contract (owner get or permission retired, resource read changed, module changed) refuses
with that ID; the prior release keeps serving (the existing replay path).

**Immutability.** A declared slot cannot be changed in place: different choices make a different
`slotRevision`, and a live booking pins its slot revision. Change = retire + new role key (§11).

**Rollback** (activating a release that predates the slot) leaves Booking rows untouched under their stored
binding. The unit stays occupied: availability and holds through any other slot of the same resource keep
refusing the overlap with `booking.noLongerAvailable` (finding 6: the writer returns it for every command but
`start`, `0126_booking_exact_sets.sql:242`, the current definition of `booking_apply`, superseding
`0090:492`), held bookings still expire through the system sweeper, and re-activating the later release
offers Cancel/Return on the same booking (same `slotId`/`slotRevision`). No action is offered while rolled
back; that announces itself and is the X17 "authorized recovery" path.

**Pre-tenant (ADR-0066).** If the planner refuses a release transition, re-baseline; build no transition.

## 6. Reader rungs

No new rung in slices 1-5: the members only author bindings the runtime already reads. The compiled floors
must equal the fixtures'. Constant names are binding; the numbers are today's and **provisional**, because
rungs are renumbered at merge (AGENTS.md §3):
- commitment-only catalog → `BOOKING_OPERATION_READER` (`booking.ts:51`, today 5);
- with start/return → `BOOKING_FULFILMENT_READER` (`:52`, today 6);
- availability query → `BOOKING_AVAILABILITY_QUERY_READER` (`:38`, today 8);
- with a block → `BOOKING_RESOURCE_BLOCK_OPERATION_READER` / `BOOKING_RESOURCE_BLOCK_QUERY_READER` (`:56-57`);
- with eligibility → `BOOKING_ELIGIBILITY_OPERATION_READER` / `BOOKING_ELIGIBILITY_QUERY_READER` (`:58-59`);
- with a set → `BOOKING_EXACT_SET_OPERATION_READER` (`:61`);
- resource-rows view → `BOOKING_TIMELINE_READER` (`resource-timeline.ts:17`) and window query
  `BOOKING_WINDOW_QUERY_READER` (`booking.ts:45`).

A resource declaration with no slot writes nothing, so it moves no floor. Before the first tenant, the
existing owed preceding-binary proofs (G19, X20) cover these floors; nothing new is owed.

## 7. Grants and company scope

- **Publishing creates no grants and no bookings** (X17). Hold/Confirm/Cancel/ChangeInterval reuse the owner's
  existing update permission, so **whoever may edit the rental order may hold its unit** (Q3) — the fixture's
  contract, and the preview says so (§7.1). `narrowPermission` (existing) narrows any of them afterwards.
- **Minted permissions** are exactly: `<res>_availability` (read on the resource), and for tracked
  `<own>_booking_steward` (transition on the owner), plus in slice 4 one update permission per set verb and
  the owner booking-detail read. They surface in `customPermissionBindings`; none is granted by the member,
  and the live evaluator stays deny-by-default until an administrator grants them
  (`postgres-provider/src/current-policy.ts:86-90`). The member never edits an existing permission's action or
  resource (C3).
- **Company (Q1).** The owner must be `entityOwned`, so every booking's company is the owner record's persisted
  company. A resource may be shared or company-owned; a shared truck or worker keeps one diary across
  companies, and B's hidden booking contributes only anonymous Busy time to A (BOOKING-2/X17, unchanged).

### 7.1 Preview sentences (slice 1, `packages/customization/src/render.ts`)

`render.ts` has no permission lines today (only block and eligibility sentences, `:306-373`). Slice 1 adds:
- slot — "Rental order can book one Equipment in the role “Equipment”: adds Hold, Confirm, Cancel."
- who may hold — "Anyone allowed to change a Rental order and see Equipment may hold, confirm and cancel its Equipment." and "Restricting Edit on Rental order does not stop Hold, Confirm or Cancel; restrict those three separately." (BOOKING-SLOT-1 fix round 1)
- first slot on a resource — "New permission: See Equipment availability. Roles with every permission receive it; no other role does." (fix round 1: all-permission staff roles and the demo roles receive it)
- resource alone — "Equipment can be booked by named record once a role books it; nothing changes until then."
- retire — "Retires the role “Equipment” on Rental order: Hold and Confirm stop; existing bookings can still be cancelled."

Named test: U · `preview names the role, its tasks, who may hold, and who receives the new permission`.

## 8. AI drafter entry and the assistant

Ships in the same slice as each member (the coverage test in `ai-draft-kinds.ts` fails closed otherwise).

```ts
declareBookableResource: { input: z.strictObject({ kind, bookableResource: z.discriminatedUnion('action', [
  z.strictObject({ action: 'declare', entityId: id, queryId: id.optional(), holdSeconds: int.optional() }),
  z.strictObject({ action: 'retire', entityId: id }) ]) }),
  guidance: 'Make a record type bookable by named record: each record has its own diary and can be held for one job at a time. Nothing changes until a role books it. Use declareBookingClass instead when units are interchangeable and assigned later.' },
declareBookingSlot: { input: z.strictObject({ kind, bookingSlot: z.discriminatedUnion('action', [
  z.strictObject({ action: 'declare', ownerEntityId: id, resourceEntityId: id, role: roleKey, roleLabel,
    fulfilment: z.enum(['scheduled','tracked']).optional() }),
  z.strictObject({ action: 'retire', slotId: id }) ]) }),
  guidance: 'Let one owner record book one named resource in a role (a rental order books one unit; a visit books a van and two installers: two slots). Tracked means the business records hand-over and return; scheduled means the booking simply ends. Each role gets Hold, Confirm and Cancel tasks. A role name is permanent.' },
```

Targets `bookableResourceTargets(source)` and `bookingSlotTargets(source)` join the prompt next to
`bookingClasses` (`ai-draft.ts:335`). Order within one change set: `addRecordType` → `declareBookableResource`
→ `declareBookingSlot` → `declareResourceBlock`. Eval cases `BS01-BS05` (one per business) join
`test/agent/build-eval-cases.ts`; BS01 is "Each rental order books one equipment unit; a unit marked Down
cannot be booked."

**A person approves the Customize change (finding 8).** The drafting agent drafts the change set that adds
or retires slots; a person reads the preview (§7.1) and publishes it. The drafter never publishes.
Test: E · `drafted slot change set stays a draft until a person publishes it`.

**The operating assistant (Q6, finding 8).** The assistant may place a **Hold only after the person approves
the plan**; **Confirm and Cancel always need a person's yes.** On `main` this holds without new code: Hold is
tier `o1`, and `operationRisk` classes every `o1` operation `needsYes` (`operations-agent/src/risk.ts:66-71`),
so a Hold step never runs before plan approval — that approval is the confirmation
`X17-DISPATCH.md:56` asks for, and the catalog's "none beyond plan approval" (`catalog.ts:353-356`) is
accurate for Hold. Confirm and Cancel are `humanRequired`: the gateway receives a confirmation grant only
for an approved step (`session.ts:2398-2405`). Test through the real assistant (operations-agent session on a
release built by the members): `test/agent/booking-slot-assistant.test.ts` · `assistant holds a unit only
after plan approval; confirm and cancel carry a person's grant` (E2).

## 9. Slices

| # | Slice | Delivers | Flips |
| --- | --- | --- | --- |
| 1 | **Hold a unit** | **first commit:** freeze today's `bookingRuleBase` operations, minted availability pair and capability rows as `test/fixtures/booking-slot/visit-equipment.golden.json`; then `declareBookableResource` + `declareBookingSlot` (scheduled; hold/confirm/cancel), three registrations for two codes, preview sentences, drafter, assistant test; then rewrite `bookingRuleBase` to call the members | audit S13 (unsupported → accepted) |
| 2 | **Hand over, return, block** | tracked fulfilment (start/return/steward), changeInterval, no-copy block + anchor-retire guard, party-as-resource test, class bridge | S12b |
| 3 | **All five through Customize** | **first commit:** freeze `dispatchDefinition` operations per business as `test/fixtures/booking-slot/dispatch-<business>.golden.json`; then build the slots with the members (role key `assignment_<i>`); served Hold → Confirm per business; rename test | — |
| 4 | **X17-4b exact set** | `declareBookingSet` + drafter + registrations | S14 |
| 5 | **X17-4a resource rows** | `addCalendarResourceRowsRevision` + drafter + view-source retire refusal | S31 |

**Slice 1 fixture users (finding 2).** After the rewrite `holdId` (`booking-rule-fixture.ts:19`) points at
`operation.custom_visit_equipment_hold`. Users on `main`: `test/unit/customization-upgrade.test.ts`
(`bookingRuleBase`, `bookingRuleDrafts`, `holdId`), `test/agent/booking-rule-eval.ts` (`holdId`, and the
literal `'custom_reserve_equipment'` at `:60`, which slice 1 changes), and
`test/postgres/build-eval-booking-rules.test.ts` (`bookingRuleDrafts`; RE01/RE02 embed `holdId`).
`test/postgres/dispatch-exact-set-serving.test.ts` has its own local `holdId` (`:93`, the set hold) and is a
`dispatch-definition` user, so it moves in slice 3 with `dispatch-day`, `dispatch-window`,
`dispatch-exact-set`, `dispatch-timeline` and `test/helpers/dispatch-journey.ts`.

**Order.** Slices 1-3 serialize with audit items 4 and 6 (all mount booking); slices 4 and 5 follow slice 1
and may run in either order. **The audit's test D merges first** (branch `audit/rental-customize`, one
commit, a test and a report, no product code): slice 1 does not start until it is on `main`, and each slice
flips its own row in D in the same commit that makes it pass.

**Slice 1 test it yourself (< 10 min):** `node --import tsx --test test/unit/customization-booking-slot.test.ts`,
then in Customize ask "Each rental order books one equipment unit", read the preview, publish, grant "See
Equipment availability" to your role (publishing grants nothing; the grant path is confirmed in slice 1),
open an order, Hold U-7 for tomorrow, Confirm; a second order's Hold of U-7 overlapping says
**No longer available**.

## 10. Acceptance

Tests: **U** = `test/unit/customization-booking-slot.test.ts`, **P** = `test/postgres/booking-slot-customize.test.ts`,
**D** = `test/unit/rental-customize-discovery.test.ts` (merges before slice 1), **E** =
`test/unit/customization-ai-draft-gates.test.ts`, **E2** = `test/agent/booking-slot-assistant.test.ts`.
Controls exist only for silent-harm claims this packet's code guards; each mutation kills exactly the named
assertion. Rows marked — re-prove guarantees Booking already owns.

**Oracle ID maps (finding 2).** A1 compares the member output with the frozen golden (never with the
rewritten `bookingRuleBase`) as canonical bytes of the operation list sorted by operation ID, after this map
and nothing else:
- operations: `custom_reserve_equipment` → `custom_visit_equipment_hold`, `custom_equipment_confirm` →
  `custom_visit_equipment_confirm`, `custom_equipment_cancel` → `custom_visit_equipment_cancel`;
- revisions: `revision.custom_visit_equipment` → the `bs_` digest, `revision.custom_equipment` → the `br_` digest;
- added key: `label` on each operation. Slot, permission, query, selection and metric IDs match literally.

A2 (slice 3) uses the per-business golden with: operations `<job>_<op>_<i>` → `<job>_assignment_<i>_<op>`;
revisions `<job>_assignment_<i>` → `bs_` digest and `<name>` → `br_` digest; selections
`<name>_availability_<i>` → `<name>_avail_<i>`; added key `label`. It **excludes the pool operation**
(`<job>_hold_pool_<i>`, `dispatch-definition.ts:26,245-256`; the member is unit-only) and compares
`resourceBlocks` separately: the golden carries it on every operation (`:232-235`), the members on one
anchor per resource, asserted as "each resource has exactly one active operation carrying the predicate".

| ID | Claim | Test · named assertion | Expected-red control |
| --- | --- | --- | --- |
| A1 | Member output equals the oracle | U · `slot operations equal the frozen visit-equipment golden` | — (oracle; any drift reds it) |
| A2 | Dispatch oracle, five businesses (slice 3) | U · `dispatch slots equal the frozen golden for <business>` | — |
| A3 | Floors unchanged | U · `compiled floors equal fixture floors` (by constant name) | — |
| C1 | A rental order can hold and confirm a unit; a second overlapping hold refuses | P · `second order hold of U-7 is booking.noLongerAvailable` | — (unit exclusion is Booking's; acceptance only) |
| C2 | Booking company = owner's persisted company | U · `shared owner type refused with its entity ID` | Remove the `entityOwned` check → red |
| C3 | No wider grant | U · `permission diff is exactly the minted IDs` (IDs, actions, resources) | Slice 1: mint availability with action `update` → red. Slice 2: mint the steward as a copy of `update` without changing action → red |
| C4 | A Down unit cannot be held through any slot | P · `hold of Down unit via second slot is booking.resourceBlocked` | — (runtime resolves per resource, `0090:7-10`; regression only) |
| C5 | Retiring a slot cannot silently drop a block | U · `retire of anchoring slot refused with the rule revision` | Remove the anchor-retire guard → red |
| C6 | Retire keeps recovery, also after replay | P · `confirmed booking cancellable after slot retirement and replay on a new base` | Replay a retired slot by identity (write nothing) → red |
| C7 | Rollback does not free the unit | P · `after rollback, hold through other slot still booking.noLongerAvailable` | — (Booking keeps occupancy under the stored binding; regression only) |
| C8 | Replay names a broken contract and keeps serving | U · `replay on base without owner update names it; prior release active` | Skip contract checks on replay → red |
| C9 | No slot re-use after retirement | U · `re-declare of retired slotId refused` | Remove the guard → red |
| C10 | Set covers every declared slot once (slice 4) | U · `set memberOperations equal slots in order` | Builder drops the last slot from `memberOperations` while keeping ≥ 2 → red |
| C11 | Set refuses a mixed owner (slice 4) | U · `slot on another owner type refused` | Remove the owner check → red |
| C12 | 20-position set rolls back with a confirmed booking (slice 4) | P · `rollback keeps the confirmed set occupying all 20 diaries` | Retire cancels on set retirement → red |
| C13 | View rows come only from the view's owner slots (slice 5) | U · `resource rows refuse a slot of another owner` | Remove the owner check → red |
| C14 | A block stays retirable after a second slot (slice 2) | U · `retire block after second slot` | Copy `resourceBlocks` onto the new slot's operations → red |
| C15 | A resource declared alone publishes and compiles (slice 1) | U · `resource alone compiles; first slot mints availability` | Mint the availability query in the resource member → red |
| C16 | A first-party resource gets tenant IDs and a binding (slice 2) | U · `party resource mints custom_ IDs bound by customPermissionBindings` | Use the entity local without the `custom_` stem → red |
| C17 | Renaming every type keeps booking working (slice 3) | P · `renamed business holds and confirms through the members` | Derive `slotId` from the owner label instead of its ID → red |
| C18 | A calendar's slot cannot be retired under it (slice 5) | U · `retire of a slot shown by a resource-rows view refused` | Remove the guard → red |
| E1 | Drafter parity and person-published change | E · `every patch kind has a drafter entry` (existing), BS01-BS05 draft, `drafted slot change set stays a draft until a person publishes it` | — |
| E2 | Assistant rule (Q6) | E2 · `assistant cannot plan Hold, Confirm or Cancel; without a person's grant the gateway refuses Confirm and Cancel; with it the person confirms` (retitled in BOOKING-SLOT-1 fix round 1 to what it asserts) | — (guard is `risk.ts`, existing; regression only) |
| E3 | Plain refusals and preview (slice 1) | U · `every refusal cause has a plain sentence with its ID`; `preview names the role, its tasks, who may hold, and who receives the new permission` | — |
| D1 | Audit flips | D · S13 accepted (slice 1), S12b accepted (slice 2), S14 (4), S31 (5) | — |

## 11. One-way doors (finding 9)

Each survives a lineage reset once a tenant exists; the owner owns them (AGENTS.md §3, STOP (a)).
1. **Role key and slot ID are permanent and never reusable** (§5 Immutability, C9). Q4 ruling: acceptable
   before the first tenant; a rename member is asked for only when a real business needs one.
2. **Scheduled vs tracked is fixed per slot.** Moving a role to tracked means a new role key and so a new
   billing subject (`booking.ts:1003,1031`). Q5 ruling: the rental order starts scheduled in slice 1 and is
   re-declared tracked under a new role key in slice 2, free while there is no tenant data; after the first
   tenant it is a one-way door.
3. **Hold time lives on the resource and is shared by every slot** (`booking.ts:673-677`). Changing it means
   retiring every slot of that resource. Q2 ruling: 15 minutes default, 24 hours maximum, one value per
   resource for slice 1. **A rental quote that waits days for a customer decision keeps its unit by Confirm,
   not by Hold:** the office Confirms the booking when the quote is sent and Cancels it when the customer
   declines or the quote lapses. Only a hold expires at its deadline; a confirmed booking is finalized only
   once its booked period has ended (`0059_booking_fulfilment.sql:98-99`), so nothing releases the unit while
   the customer decides. **Until date triggers land, a person must Cancel a lapsed quote's booking.** Otherwise
   the unit stays unavailable for the whole quoted period, and the sweeper then records the booking as completed
   (scheduled) or no-show (tracked) (owed: QUOTE-LAPSE-CANCEL, after X4 date triggers). A longer automatic
   hold would be a new resource declaration with a wider maximum, i.e. door 3 itself, and is not planned.
4. **Whoever may edit the owner record may hold its resource** (§7, Q3); narrowing comes afterwards with
   `narrowPermission`. The preview states it.
5. **Unit `each`, scale 0 is frozen in the schema** (§3.1). Billing by day uses the rate-plan member, whose
   unit must match (`booking.ts:1034`); that is a separate packet and not verified here.

## 12. Owner rulings (2026-12-06, recommended answers accepted)

1. Owner record company-owned — **yes** (§7). 2. Hold 15 min / 24 h per resource — **yes**, quote answer in
§11.3. 3. Anyone who can edit the job may hold its resource — **yes**, preview says so (§7.1). 4. Role names
permanent — **yes** (§11.1). 5. Rental order scheduled in slice 1, tracked in slice 2 under a new role — **yes**
(§11.2). 6. Assistant Hold after plan approval; Confirm/Cancel need a person — **yes** (§8, E2). 7. Party as a
bookable type in v1 — **yes**, with eligibility to narrow or a tenant Technician type (§3.6).

Writer's calls kept from the first draft: a class member type may also be a named-unit resource (the diary key
is shared, tested in slice 2); digest revisions with the oracle mapping revision IDs (§10); relabel is out of
scope (`roleLabel` is in no revision); steward recovery (swap, correctActuals) is a later member.
