# BOOKING-SLOT-UI · Booking a unit from a record page

**Status: DESIGNED (2026-12-06, cloud lane, docs only, no product code).** Base `origin/main` `3ce189bc5`.
Inputs: `docs/design-notes/BOOKING-SLOT.md` (branch `packet/BOOKING-SLOT-DESIGN`, incl. §11.3 owner ruling);
branch `packet/BOOKING-SLOT-1` (`packages/customization/src/booking-slot.ts`, record
`docs/execution/packets/BOOKING-SLOT-1.md`, review `docs/execution/reviews/BOOKING-SLOT-1-review.md`: DEFECT 2,
DEFECT 3, NOTE 6, NOTE 8, NOTE 11, PLAIN ANSWER a-d); `docs/design-notes/FORMS-UX.md` (branch
`packet/FORMS-UX-DESIGN`); the BILLING-BINDINGS-1A precedent (branch `packet/BILLING-BINDINGS-1A`,
`packages/customization/src/apply/billing-binding.ts:512-552`). Unless stated, line numbers are on `origin/main`.

## 1. The problem in plain words

After BOOKING-SLOT-1 an owner can say in Customize "each rental order books one equipment unit". Publishing
adds three operations, Hold, Confirm and Cancel Equipment. But nobody can use them from the app:

- **Hold** needs a unit and a time range. The record page shows each operation as a bare button that posts
  only the record id and revision (`apps/web/src/component-registry.ts:1824`). So Hold always fails
  (review DEFECT 2).
- **Confirm and Cancel** need the booking's id and revision. A person has no way to know those, and should
  never have to type an id.
- **Free or busy is never shown.** The availability read exists (`<res>_availability`, minted by the first role),
  but no screen asks it.
- **The assistant cannot plan Hold.** The planner refuses nested arguments (`packages/operations-agent/src/session.ts:1931-1940`),
  and Hold's `interval` is nested. It cannot plan Confirm or Cancel either: it has no booking id to give, and
  child-read coverage is missing (`session.ts:1541-1545`, `packages/domain/src/app/capability-children.ts:77-82`).

**Rental scenario (the walkthrough).** The customer signs the contract, so staff move Rental order RO-1042 to
Reserved. Staff open the order and press **Hold Equipment** (or **Book Equipment**, §3.4). A dialog asks
**When** first: Mon 14 Dec 08:00 to Wed 16 Dec 17:00, in the company's time zone. It then asks **Which
equipment**. The list shows every unit with a plain status: "Excavator U-7 · Free", "Excavator U-9 · Busy until Tue
12:00", "Excavator U-3 · Marked Down". Staff pick U-7. The review says "Excavator U-7 is free for these
hours." Staff press Hold, and the result says "Held until 10:15. Confirm before then or the unit is released." The
bar now shows **Confirm Equipment** and **Cancel Equipment**. Confirm shows the booking it will confirm,
"Excavator U-7 · Mon 14 Dec 08:00 – Wed 16 Dec 17:00 · held until 10:15". Staff confirm. Later the customer
calls off, and **Cancel Equipment** (with an optional reason) releases U-7. Owner ruling §11.3 says the rental
setup books at contract time, and a hold lasts at most the resource's hold time (15 minutes by default, 24 hours
at most). So in this setup Hold → Confirm happens at the counter, or in one press with Book.

**Handyman scenario.** A Service visit books a Van and two Installers: three roles `van`, `installer_1` and
`installer_2` (two roles on one Installer type, BOOKING-SLOT §2). The visit page shows one Hold/Book Task per role.
The dispatcher books the van and then each installer for Thu 09:00–12:00, and each picker shows who is free
at those hours. If the business wants all three or none in one press, that is the exact set (BOOKING-SLOT
slice 4, §3.6 Q9), not this packet.

## 2. Which blocks, and why not a booking screen

The X17 exact-set screen (`apps/web/src/surface-runtime.ts:5988-6350`, `bookingSetTask`) is the
booking-specific route. It hand-builds pickers, datetime fields, offsets and its own refusal text, and it is
reached only from a resource-rows calendar. The owner rule is building blocks only, so this design does **not**
copy it. It extends the generic **record Task**, the `composition.actions` block that already gives a record page
"1 · Enter details → 2 · Review and confirm → 3 · Result" (`apps/web/src/surface-composition.ts:2435`). That
block already has:
- inputs of type `reference` with a list query, a label field and eligibility (`packages/canonical-model/src/schemas.ts:928-970`);
- step bindings with nested paths up to 3 deep (`schemas.ts:971-988`), built by `surface-composition.ts:3083-3100`,
  so `['arguments','interval']` and `['arguments','resourceId']` can already be written;
- `literal`, `record`, `input` and `step` value sources, and conditions that hide a Task (`schemas.ts:826-847, 871-875`);
- a review step for every non-`o0` or confirmed step (`surface-composition.ts:79-99`), and a server-issued
  grant at confirm for `humanRequired` steps (`:3155-3171`);
- ownership of the bare command: a single-step Task that binds `recordId` hides the command's dead button
  (`component-registry.ts:1770-1792`). **This alone closes DEFECT 2** once the Tasks exist.

The **popup block** (`addPopupActionRevision`, `packages/canonical-model/src/popup-actions.ts`) already
lists every single-step record Task that binds `recordId` and `expectedRevision` (`:251-311`). With it the
owner can put a relabelled button on the command bar ("Reserve excavator"). It needs no change. Unit and
interval inputs are not `automatic` (`:283-299`), so they stay person-entered (§3.7).

### 2.1 Extensions to the Task block (each generic, each an optional v6 key)

| # | Extension | Shape | Generic use beyond booking |
| --- | --- | --- | --- |
| T1 | **Interval input** | `compositionInput.type` gains `'interval'`; value `{kind:'time', start, end, startOffsetSeconds?, endOffsetSeconds?}` (the exact shape `booking-binding-schema.ts:135-141` validates), bound whole to one path | any Task that writes a start/end pair |
| T2 | **Availability on a reference input** | `compositionInput.availability?: {query: queryReference /* a booking.availability Q2 */, interval: inputId, work: operationReference /* the Hold */}` | every bookable type, all five businesses |
| T3 | **Booking value source** | `compositionValue` gains `{source:'booking', slotId, field: 'bookingId'\|'revision'\|'state'\|'resource'\|'start'\|'end'\|'holdUntil'}` | conditions and steps of any Task on a booking owner (e.g. "Sign contract" can require a confirmed unit) |
| T4 | **Step result read** | `{source:'step', stepId, field, of?: 'result'}`: today `step` reads only the step's read-back record (`surface-composition.ts:612-613, 3191`); `of:'result'` reads the capability result | chaining any capability step (Hold → Confirm) |
| T5 | **Offer only where preconditions hold** | runtime rule, no schema: a Task is offered only when each step operation's precondition holds on the record. This is the check bare commands already make (`component-registry.ts:2668-2679`), added to the offer loop at `surface-composition.ts:390-410` | every Task over a guarded operation |

The compiler checks each key against the release (refusals in §5):
- T2's `query` is an active `booking.availability` Q2 whose resource query's entity equals the input's list
  entity, and `work` is the `hold` of a slot that owns the record's entity.
- T3's `slotId` is an active slot (or a retired one that still has an active Cancel) on the surface's entity,
  and that entity has the bookings query of §3.2.

These are new composition keys, so slice 1 raises a surface-composition reader floor. Its number is assigned at
merge (AGENTS.md §3). It is not a STOP (a): the keys are optional and additive, and absence keeps historical
bytes (the ADR-0047 §7 pattern).

## 3. How it works

### 3.1 Customize adds the Tasks (the bindRatePlan precedent)

Yes. **`declareBookingSlot` writes the role's Tasks onto the owner's record page**, as `bindRatePlan` writes
Generate's Task (`apply/billing-binding.ts:512-552`: `recordComposition`, duplicate-ID refusal,
`RECORD_ACTION_DISPLAY_LIMIT` refusal, IDs derived from the recorded operation ID so replay never re-derives).
For role `<role>` on owner `<own>`, with `<op>` = `ns:operation.<own>_<role>`:

| Task (`ns:action.<own>_<role>_<verb>`) | Inputs (order) | Step bindings | Condition (T3) |
| --- | --- | --- | --- |
| **Hold {Role}** | When (T1, required); Which {Resource} (`reference` over the resource's offered list query + label field, T2) | `recordId`, `expectedRevision` (record); `arguments.resourceId` ← input; `arguments.quantity` ← literal `'1'`; `arguments.interval` ← input | booking `state` equals `null` |
| **Book {Role}** (§3.4) | as Hold | step 1 = Hold as above; step 2 = `<op>_confirm` with `arguments.bookingId` / `bookingRevision` ← T4 from step 1 | booking `state` equals `null` |
| **Confirm {Role}** | none | `recordId`, `expectedRevision`; `arguments.bookingId` / `bookingRevision` ← T3 | booking `state` equals `'hold'` |
| **Cancel {Role}** | Reason (text, optional, multiline) | as Confirm, plus `arguments.reason` ← input | booking `state` notEquals `null` |

At most two of the four show at a time (none, held, confirmed). The Task labels are the operations' labels
(`<Verb> <roleLabel>`; Book is "Book {roleLabel}"). A role adds 4 actions, so three roles add 12. When the page
would pass the limit, the slot refuses with *"The {Owner} page already shows 24 actions; this role needs 4
more."* After the Tasks exist, DEFECT 2's temporary skip (filtering `booking.commitment/v1` commands in
`surface-contract.ts:728-735`) can be removed, because `taskOwnsCommand` hides the bare commands.

### 3.2 Confirm and Cancel find the current booking without an id

There is **at most one live booking per (owner record, role)**. The unique index `booking_live_owner_slot` on
`(owner_key, slot_id) WHERE state IN ('hold','confirmed','inUse')` enforces it
(`db/migrations/0059_booking_fulfilment.sql:139-141`; a second Hold is `booking.slotOccupied`). So "this order's
Equipment booking" is well defined, and T3 reads it:

1. **The first role on an owner mints the owner's bookings read.** That is a permission `ns:permission.<own>_bookings`
   (action `read` on the owner) and a Q2 get `ns:query.<own>_bookings` (`booking.ownerUsage` binding,
   `queries.owner` = the owner get). The compiler requires exactly this, with a permission distinct from the owner
   read (`packages/canonical-model/src/booking.ts:355-400`). BOOKING-SLOT §3.4 already mints the same pair "when
   absent" for sets, so the IDs are shared and a later set reuses them. A later role verifies them **by
   meaning, not bytes** (the DEFECT 1 lesson: permission id, action, resource; query id, tier, permission,
   read model).
2. **When the record page renders** and some offered Task uses T3, the runtime reads `<own>_bookings` once
   for the record, as the exact-set screen does (`surface-runtime.ts:5842-5872`, `currentGroups`). It keeps the
   live booking per slot: `bookingId`, `revision`, `state`, `resourceId`, `agreed`. `resource` resolves to the
   unit's title through the slot's resource get, under the person's own read. If no booking is live, `state` is
   `null`.
3. **The review pins what the person saw.** The Task's prepared plan captures `bookingId` and `revision` at
   review (the plan already freezes inputs and display copy, `surface-composition.ts:2969-2990`). Confirm
   sends that revision. If anything moved the booking in between (an expiry, another person's Cancel, later
   ChangeInterval), Booking answers `booking.staleRevision` (`0126_booking_exact_sets.sql:166, 218`) and nothing
   is confirmed blind (control S3).

Not verified here: that `booking_owner_usage`'s per-booking terms (`0062_booking_recovery.sql:173-220`,
`booking_usage_terms`) carry `revision`, `state`, `resourceId`, `agreed` and the hold deadline for a plain slot.
The exact-set reader (`SavedExactBooking`, `booking-binding-schema.ts:109-123`) relies on all but the deadline.
Slice 1 starts with a test that pins the shape. If the deadline is absent, `holdUntil` is dropped and the
expired case is told by the refusal (§3.5).

### 3.3 Availability before Hold (T2)

- **Order.** *When* comes before *Which*. Until the hours are valid, the picker says "Choose the hours first
  to see which units are free." Without JavaScript, "Find free units" re-renders the entry step (the Task's
  existing edit loop). With JavaScript, the list refreshes on change. Both are progressive enhancement
  (FORMS-UX §4).
- **The read.** Each page of the resource list (16 rows) is checked with one call to `<res>_availability`:
  the first row is the anchor, the other 15 go in `among` (`BOOKING_AVAILABILITY_MAX_AMONG = 15`,
  `booking.ts:40`). The call also passes `from`/`until` (the interval resolved against the company calendar),
  `quantity: '1'` and `work: {operationId: <op>_hold, recordId, companyId}`, so blocks and eligibility for
  *this* order apply (`packages/postgres-provider/src/booking-availability.ts:17-31, 66-130`).
- **What each row says** (from `available`, `fits`, `blocked`, `conflict`, `segments`, built in
  `db/migrations/0091_booking_resource_eligibility.sql:29-65`): **Free**, **Busy until {time}** / **Busy for part of
  these hours**, **Marked Down** (blocked), **Not allowed for this order** (ineligible). Every row is listed, and
  only Free rows can be chosen (owner Q5). A unit the person cannot read is not listed. The answer's `omitted`
  count is shown as "{n} units you cannot see are not listed".
- **Review re-check.** The review step asks again for the chosen unit and says "Excavator U-7 is free for
  these hours" or "is no longer free; choose again". This works like `stockImpacts` ("After you post",
  `schemas.ts:994-1016`) and is advisory. The Hold itself is the only authority, and it refuses an overlap with
  `booking.noLongerAvailable`.
- **Without the availability grant.** Minted permissions reach only roles that hold every permission (review
  DEFECT 3). If the person lacks `<res>_availability`, the picker lists units with no status and says "You
  cannot see which units are free; Hold still checks for you." Hold is not blocked (owner Q6).

### 3.4 The interval control (T1), Hold time and Book

- Two `datetime-local` fields, **Start** and **End**. Under them is one line: "Times are in {zone}, the company
  calendar." The value is wall time in the company zone (the shape booking takes, see
  `test/postgres/booking-slot-customize.test.ts:25-29` on `packet/BOOKING-SLOT-1`). Resolution reuses
  `resolveTypedEntry` (as the exact-set screen does at `surface-runtime.ts:6182-6200`). In a daylight-saving
  overlap the person is asked "Which 01:30?" with the two offsets, and it **never picks one silently** (control
  S6). In a gap the person is told "02:30 does not exist on that day". End must be after Start. Grain is `time`
  only in v1 (owner Q7).
- The Hold result and the Confirm review state the hold deadline: "Held until 10:15 (holds last 15 minutes)".
- **Book {Role}** = Hold then Confirm in one review and one press. The owner's contract-time ruling (§11.3)
  makes this the usual path for rental, because a hold that has to outlive a signature cannot. Confirm is
  `humanRequired`, so the Task issues the person's grant at confirm, as for any confirmed step
  (`surface-composition.ts:3155-3161`). If step 2 refuses, step 1's hold stands and the result says so. It
  expires on its own, or the person presses Confirm or Cancel. This is the Task block's existing
  "Outcome and recovery" phase.

### 3.5 Refusals in plain words

Booking returns codes, and the web layer has no sentence for any of them today. The exact-set screen shows one
generic line (`surface-runtime.ts:6111`). Slice 1 adds a row per code to `apps/web/src/message-catalog.ts`. The
Task shows the sentence, keeps the inputs and, for an availability refusal, re-checks the list. `{Unit}` is
the unit's title, `{Owner}` the record type label, `{Role}` the role label.

| Code (source) | Sentence | Then |
| --- | --- | --- |
| `booking.noLongerAvailable` (`0126:242`) | "{Unit} was taken for part of these hours while you were choosing. Choose another unit or other hours." | list refreshed |
| `booking.staleRevision`, booking now expired | "The hold on {Unit} ran out at {time}. Hold it again." | Hold/Book Tasks return |
| `booking.staleRevision`, otherwise | "This booking changed since you opened it. It is now {state}; check it and try again." | Task re-reads |
| `booking.staleOwnerRevision` (`0126:112`) | "This {Owner} was changed since you opened it. Reload it and try again." | — |
| `booking.slotOccupied` | "This {Owner} already has a {Role} booking. Confirm or cancel it first." | — |
| `booking.invalidState` (`0126:219, 231`) | "This booking is already {state}; there is nothing to {verb}." | — |
| `booking.resourceBlocked` (slice 2 rules) | "{Unit} is marked {state} and cannot be booked." | list refreshed |
| `booking.resourceIneligible` | "{Unit} is not allowed for this {Owner}." | list refreshed |
| `booking.endpointUnavailable`, `booking.calendarChanged` | "Those times do not fit the company calendar. Check Start and End." | — |
| `booking.ownerStateNotAllowed` (new, §3.6) | "{Role} can be booked only while this {Owner} is {states}." | — |
| `booking.approvalRequired` | "This needs your confirmation; open the task again and confirm." | — |

### 3.6 When booking is allowed: the business decides (NOTE 11)

A new Customize member **`limitBookingStates`** sets when each role may book:

```ts
export const BookingStatesPatch = z.strictObject({
  kind: z.literal('limitBookingStates'),
  slotId: id,
  revision: id,              // ns:revision.bst_<sha256(['booking.states/v1', slotId, choices])>
  choices: z.strictObject({
    stateField: id,          // the owner's lifecycle state field (offered)
    states: z.array(id).min(1).max(20), // offered states of that machine; Hold, Book and Confirm only
  }).nullable(),             // null retires the limit: booking open in every state again
});
```

It is a separate member and not a reserved key on the role. The review's NOTE 11 suggested reserving a key
there, and this departs from it (owner Q3). A role's choices are hashed into its permanent revision, so a
business that changes *when* it books would need a new role key and a new billing subject. As a rule member it
is retired and re-declared, as `declareResourceBlock` is. Examples: rental books in Reserved; repair books
in Scheduled and In progress; the handyman visit in Scheduled. **Cancel is never limited.** A booking can always
be released, the recovery rule of BOOKING-SLOT §5.

Enforcement is server-side, so the assistant and any API caller obey it, not only the button:
1. Apply writes `precondition` on the role's `hold` and `confirm` operations: any-of `statePrecondition(stateField, s)`
   (the helper Customize lifecycles already use, `packages/customization/src/apply/lifecycle.ts:190-193`).
2. **Compiler.** Today `booking.ts:664-671` refuses every booking operation with a non-true precondition. Slice 3
   admits exactly one shape: an any-of of state equalities over the owner's own lifecycle field, on
   `hold`/`confirm`/`changeInterval` of `booking.commitment/v1`.
3. **Executor.** The gateway only checks that a precondition is well formed. It does not evaluate it for a
   capability effect (`packages/runtime/src/semantic-operation-gateway.ts:1328-1359`). So today an admitted
   precondition on a booking operation would be **silently ignored**. That is the silent harm (control S1).
   `BookingCapabilityExecutor.prepareAuthorization` already reads the owner row for its company
   (`packages/postgres-provider/src/booking-capability-executor.ts:178-195`). It also reads the revision and
   state column, evaluates the precondition when the revision equals `expectedRevision`, and otherwise refuses
   `booking.ownerStateNotAllowed`. A state change between that check and the write moves the owner revision, so
   `booking_apply`'s lock-time check answers `booking.staleOwnerRevision` (`0126:112`). No migration is needed.
4. **Buttons.** T5 hides Hold/Book/Confirm outside those states with no extra Task condition, because the
   Task reads the operation's own precondition.

### 3.7 How Customize offers it

- **Preview** (`packages/customization/src/render.ts`, BOOKING-SLOT-1 sentences plus these):
  "Adds to the Rental order page: Hold, Book, Confirm and Cancel Equipment." and "New permission: See Rental order
  bookings. Roles with every permission receive it; no other role does." The second uses the DEFECT 3 wording.
  For a state limit: "Equipment can be held, booked and confirmed only while a Rental order is Reserved.
  Cancel is always allowed."
- **Drafter** (`ai-draft-kinds.ts`): `limitBookingStates: {action:'limit', slotId, states:[labels]} | {action:'open', slotId}`.
  Guidance: "Say when this role may be booked: the owner record's states. Cancel is always allowed." Targets
  list each role's owner lifecycle and its states. Eval case BS06: "Equipment is booked only once the rental order is
  Reserved."
- **Popup block**, unchanged: Hold, Confirm and Cancel appear in `popupOptions` (single step, system bindings),
  so the owner may relabel and place one ("Reserve excavator"). Book has two steps and stays a Task only.
  Prefilling the hours from the order's own Start/End fields is owner Q8.

### 3.8 The assistant

**Decision: teach the planner a flat form and keep one wire shape.** Flattening the executor's arguments
would change the `booking.commitment/v1` call contract, which the UI Task, the executor's key list
(`booking-capability-executor.ts:65-68`), `booking_apply`, the exact set and the frozen goldens all share. The
model gets flat arguments instead, and the host builds the nested ones.

- **Hold.** For a `booking.commitment/v1` `hold`, `#planStep` (beside the exact-set branch, `session.ts:1924-1930`)
  accepts the strict flat object `{resourceId: uuid, start: 'YYYY-MM-DDTHH:mm', end, startOffsetSeconds?,
  endOffsetSeconds?}`. It builds `{resourceId, quantity:'1', interval:{kind:'time', start, end, ...}}`. Ambiguous
  or missing local times are refused with a question to the person, never resolved silently. The plan check
  asks `<res>_availability` for that unit and those hours (advisory). **The plan card is rendered from the built
  wire arguments**: "Hold Equipment on RO-1042: Excavator U-7, Mon 14 Dec 08:00 – Wed 16 Dec 17:00 (company time),
  free now; a hold lasts 15 minutes". So what the person approves is exactly what is sent (control S5).
- **Confirm / Cancel.** The model passes `{}` (Cancel: optional `reason`). The planner resolves the role's live
  booking through `<own>_bookings` under the person's grants, as T3 does, and pins `bookingId` and
  `bookingRevision`. With no live booking it answers "RO-1042 has no held Equipment". The card names the unit,
  hours and state.
- **Child reads.** `#children` skips child snapshots for exact sets (`session.ts:1536-1542`), and slice 4 widens
  that to every `booking` binding: Booking rechecks under its own locks. `capability-children.ts` is unchanged.
- **Who confirms (owner rule, NOTE 8).**
  - Hold is tier `o1`, and `operationRisk` classes every `o1` step `needsYes` (`packages/operations-agent/src/risk.ts:66`).
    So an assistant Hold runs only after the person approves the plan that names unit and hours.
  - Confirm and Cancel are `humanRequired`. The gateway receives a grant only for an approved step
    (`session.ts:2398-2405`), and the executor verifies and attests it (`booking-capability-executor.ts:257-283`).
  - E2's assertions flip from "cannot plan" to these three facts (§4).

**Hold's confirmation: keep `confirmation: 'none'` (owner Q1).** In the app the person's own press after
the review is the act, and the review is always shown because Hold is `o1` (`surface-composition.ts:79-99`). In
the assistant, the person's plan approval is the yes. A hold is temporary and releases itself within the
resource's hold time (at most 24 h), and staff pressing Hold is a person acting. Making it `humanRequired`
would be cheap in the UI, because the grant is issued at confirm. It would add an approval-attest row per hold,
and it would change the slot golden (BOOKING-SLOT §3.2 writes `'none'` for hold). That is the alternative if the
owner wants every assistant hold attested per step.

## 4. Test plan

Tests: **U** = `test/unit/booking-slot-ui.test.ts`, **P** = `test/postgres/booking-slot-ui.test.ts`, **B** =
`test/browser/booking-slot-ui.spec.ts` (Playwright, `--trace off`), **E2** = `test/agent/booking-slot-assistant.test.ts`
(existing, assertions flip). Controls exist only for silent-harm claims this packet's code guards. Each mutation
kills exactly the named assertion.

| ID | Claim | Test · named assertion | Expected-red control |
| --- | --- | --- | --- |
| S1 | A Hold or Confirm outside the allowed states is refused on every channel (slice 3) | P · `API hold of a Draft order is booking.ownerStateNotAllowed` | Executor skips the state check → the hold succeeds → red |
| S2 | The state check cannot race a transition (slice 3) | P · `transition between check and write answers staleOwnerRevision` | — (`booking_apply` owner-revision lock, regression only) |
| S3 | Confirm acts only on the booking the person reviewed (slice 1) | P · `confirm after a concurrent change is booking.staleRevision` | Task re-reads `revision` at submit instead of the pinned review value → red |
| S4 | A role's bookings read is read-only and distinct (slice 1) | U · `permission diff is exactly the minted IDs` (extends C3) | Mint `<own>_bookings` with action `update` → red |
| S5 | The assistant sends exactly what the person approved (slice 4) | E2 · `planned hold interval and unit equal the approved card` | Planner drops `startOffsetSeconds` when building `interval` → red |
| S6 | An ambiguous local time is never resolved silently (slice 1) | U · `daylight-saving overlap asks which offset` | Interval input defaults to the first offset → red |
| A1 | Tasks hide the bare commands (DEFECT 2) | U · `record page offers Hold Task, no bare Hold command` | — |
| A2 | Confirm and Cancel find the booking with no id typed | P · `confirm and cancel resolve the order's live booking per role` | — (SQL refuses another owner's booking, review NOTE 6; regression only) |
| A3 | Availability statuses | P · `picker marks free, busy, down and ineligible for this order` | — (advisory; Hold is the authority) |
| A4 | Every booking code has a sentence | U · `every booking refusal has a plain sentence` | — |
| A5 | Book = Hold then Confirm, one review | P · `book holds and confirms; a refused confirm leaves the hold and says so` | — |
| A6 | Assistant rule | E2 · `hold runs only after plan approval; confirm and cancel carry a person's grant; none plan without the person` | — (`risk.ts` and gateway, regression only) |
| A7 | Five businesses, renamed | U · `tasks per role for rental, repair, distribution, logistics, handyman; labels follow renamed roles` | — |
| A8 | Rental walkthrough on a screen | B · `staff hold, confirm and cancel Excavator U-7 on a rental order` (scripted Customize → publish → page) | — |
| A9 | Handyman | B · `visit books a van and two installers; a busy installer is not choosable` | — |

## 5. Slices

| # | Slice | Delivers | Depends on |
| --- | --- | --- | --- |
| 1 | **Hold, Confirm, Cancel from the page** | T1, T3, T5; `declareBookingSlot` writes the Tasks and mints `<own>_bookings`; picker without status; refusal sentences; the shape test of §3.2; DEFECT 2 skip removed. S3, S4, S6, A1, A2, A4, A7, A8 (without statuses) | BOOKING-SLOT-1 on `main` (its fix round includes DEFECT 2's skip); FORMS-UX-1 slice 1 merged first or rebased onto |
| 2 | **See who is free; Book** | T2 statuses and review re-check; T4 and the Book Task. A3, A5, A9 | 1 |
| 3 | **When booking is allowed** | `limitBookingStates` (patch, apply, preview, drafter, refusal code, three registrations as in BOOKING-SLOT §4), compiler admission, executor check. S1, S2 | 1; serializes with BOOKING-SLOT slice 2 (both mount booking operations) |
| 4 | **Assistant** | flat Hold, booking resolution for Confirm/Cancel, child-read widening, plan card. S5, A6 | 1 (3 for state refusals in plans) |

Slice 1 test it yourself (< 10 min): `node --import tsx --test test/unit/booking-slot-ui.test.ts`; then `corepack pnpm dev`,
build Equipment and Rental order (company-owned) and ask "Each rental order books one equipment unit". Publish,
open an order as Admin, press Hold Equipment, enter Mon 08:00 to Wed 17:00, pick U-7, Hold. Then Confirm (the
review shows the booking) and Cancel. A second order's Hold of U-7 for overlapping hours gives the
noLongerAvailable sentence.

**Coordination with FORMS-UX-1.** This packet adds controls and does not restyle any. T1's two fields, T2's
picker and the Reason box render through the field anatomy FORMS-UX-1 slice 1 introduces (one `form-field`
wrapper, label, hint, error; FORMS-UX §3 slice 1). No CSS changes. Status words are text, not new colour tokens.
Before building, grep the class names FORMS-UX §4 lists as pinned by tests. The Task dialog itself
(`composition-task-*`) is outside FORMS-UX's scope and keeps its markup.

## 6. Owner questions (each with a recommended answer)

1. **Should Hold need a per-step confirmation from the person, as Confirm does?** *Recommended: no.* The
   review step plus the press in the app, and plan approval in the assistant, are the person's yes. A hold
   expires by itself (§3.8).
2. **Offer "Book {Role}" (hold and confirm in one press) beside Hold?** *Recommended: yes.* Your contract-time
   rule makes it the usual rental path. Hold stays available for counter use.
3. **Is "when booking is allowed" a separate setting (a rule) rather than part of the role?** *Recommended: separate.*
   Then changing it never needs a new permanent role name (§3.6).
4. **One list of states for Hold, Book and Confirm, with Cancel always allowed?** *Recommended: yes.* Split
   per action only when a business asks.
5. **Busy units in the picker: hidden, or shown and not choosable?** *Recommended: shown with the reason
   ("Busy until Tue 12:00", "Marked Down"), not choosable.* Staff learn why a unit is missing.
6. **Who sees free/busy and the order's bookings?** *Recommended:* walk through with Admin now, because the
   minted reads reach only all-permission roles (DEFECT 3). Build the generic "give this permission to a
   role" member once, shared with BILLING-BINDINGS §7, as its own packet before the first non-Admin user.
7. **Day bookings (whole days, no hours)?** *Recommended: hours only in v1.* Add the day grain when a
   business needs it.
8. **Prefill the hours from the order's own Start/End fields?** *Recommended: yes, later.* Do it as a default
   offered through the popup block, which the person can still change (a slice after 4).
9. **Handyman "all three or none" in one press?** *Recommended:* the exact set (BOOKING-SLOT slice 4) is the
   all-or-nothing answer. Until then, one Task per role. Later, move the exact-set screen onto the same Task
   block (T1-T3) so there is one booking UI, not two.

## 7. Not verified in this lane

The usage terms' fields for a plain slot, including the hold deadline (§3.2). Whether `previewTaskEligibility`
needs the precondition read added or the composition offer loop must evaluate it (T5). The exact message the
Task shows for a mid-Task refusal today. Any screen: no browser walkthrough was run. All citations were read on
the branches named in the header.
