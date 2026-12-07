# BOOKING-SLOT-UI · Booking a unit from a record page

**Status: AMENDED 3 (2026-12-06, slice-1 build lane; round 3 records the orchestrator ruling on live mode).** Designed on base `origin/main`
`3ce189bc5`; amended from the Critical design read `docs/execution/reviews/BOOKING-SLOT-UI-design-read.md`
(VERDICT: BUILD WITH AMENDMENTS), every finding verified against the code (§8), then amended a second time from the
confirming read `docs/execution/reviews/BOOKING-SLOT-UI-design-confirm.md` (VERDICT: AMEND AGAIN; §8, round 2). Inputs:
`docs/design-notes/BOOKING-SLOT.md` (branch `packet/BOOKING-SLOT-DESIGN`, incl. §11.3 owner ruling); branch
`packet/BOOKING-SLOT-1` (`packages/customization/src/booking-slot.ts`, record
`docs/execution/packets/BOOKING-SLOT-1.md`, review `docs/execution/reviews/BOOKING-SLOT-1-review.md`: DEFECT 2,
DEFECT 3, NOTE 6, NOTE 8, NOTE 11, PLAIN ANSWER a-d; orchestrator amendment
`docs/execution/reviews/BOOKING-SLOT-1-orchestrator-amendment.md`); `docs/design-notes/FORMS-UX.md` (branch
`packet/FORMS-UX-DESIGN`); the BILLING-BINDINGS-1A precedent (branch `packet/BILLING-BINDINGS-1A`,
`packages/customization/src/apply/billing-binding.ts:512-552`). Unless stated, line numbers are on `origin/main`.

## 1. The problem in plain words

After BOOKING-SLOT-1 an owner can say in Customize "each rental order books one equipment unit". Publishing
adds three operations, Hold, Confirm and Cancel Equipment. But nobody can use them from the app:

- **Hold** needs a unit and a time range. A bare command button posts only the record id and revision
  (`apps/web/src/component-registry.ts:1824`), so Hold would always fail (review DEFECT 2). BOOKING-SLOT-1
  therefore keeps unit-booking commands off the record page for good (§3.1).
- **Confirm and Cancel** need the booking's id and revision. A person has no way to know those, and should
  never have to type an id.
- **Free or busy is never shown.** The availability read exists (`<res>_availability`, minted by the first role),
  but no screen asks it.
- **The assistant cannot plan Hold.** The planner refuses nested arguments (`packages/operations-agent/src/session.ts:1931-1940`),
  and Hold's `interval` is nested. It cannot plan Confirm or Cancel either: it has no booking id to give, and
  child-read coverage is missing (`session.ts:1541-1545`, `packages/domain/src/app/capability-children.ts:77-82`).

**Rental scenario (the walkthrough).** The customer signs the contract, so staff move Rental order RO-1042 to
Reserved. Staff open the order and press **Hold Equipment** (or **Book Equipment**, §3.4). A dialog asks
**When** first: Mon 14 Dec 08:00 to Wed 16 Dec 17:00, "Times are in Europe/Berlin, the business calendar". It
then asks **Which equipment**. The list shows every unit with a plain status: "Excavator U-7 · Free", "Excavator
U-9 · Busy until Tue 12:00", "Excavator U-3 · Marked Down". Staff pick U-7. The review says "Excavator U-7 is free
for these hours." Staff press Hold, and the result says "Held until 10:15. Confirm before then or the unit is
released." (slice 2; slice 1 says "Equipment held. Confirm it before the hold runs out.", §3.4). The bar now shows
**Confirm Equipment** and **Cancel Equipment**. Confirm shows the booking it will confirm, "Excavator U-7 · Mon
14 Dec 08:00 – Wed 16 Dec 17:00 · held until 10:15", and refuses to render if it cannot show the unit's title
(§3.2). Staff confirm. Later the customer calls off, and **Cancel Equipment** (with an optional reason) releases
U-7. Owner ruling §11.3 says the rental setup books at contract time, and a hold lasts at most the resource's
hold time (15 minutes by default, 24 hours at most). So in this setup Hold → Confirm happens at the counter, or
in one press with Book.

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
  a condition whose value is unavailable never holds (`surface-composition.ts:626-636`);
- a review step for every non-`o0` or confirmed step (`surface-composition.ts:79-99`), and a server-issued
  grant at confirm for `humanRequired` steps (`:3155-3171`);
- Tasks read the operation catalog (`surface-composition.ts:3058-3066`), not the page's command list, so a
  Task can run an operation that has no bare command on the page.

The **popup block** (`addPopupActionRevision`, `packages/canonical-model/src/popup-actions.ts`) lists every
single-step record Task that binds `recordId` and `expectedRevision` (`:254-311`). With it the owner can put a
relabelled button on the command bar ("Reserve excavator"). It needs **one change** (Finding 5): the runtime
filter `availablePopups` drops any popup whose Task has a condition not sourced from a record field
(`packages/runtime/src/popup-actions.ts:44-49`), and every booking Task carries a T3 condition. §3.7 teaches it
the declared-read source. Unit and interval inputs are not `automatic` (`popup-actions.ts:278-294`), so they
stay person-entered.

### 2.1 Extensions to the Task block (each generic, each an optional v6 key or a named runtime rule)

| # | Extension | Shape | Generic use beyond booking |
| --- | --- | --- | --- |
| T1 | **Interval input** | `compositionInput.type` gains `'interval'`; value `{kind:'time', start, end, startOffsetSeconds?, endOffsetSeconds?}` (the exact shape `booking-binding-schema.ts:135-141` validates), bound whole to one path | any Task that writes a start/end pair |
| T2 | **Availability on a reference input** | `compositionInput.availability?: {query: queryReference /* a booking.availability Q2 */, interval: inputId, work: operationReference /* the Hold */}` | every bookable type, all five businesses |
| T3 | **Booking value source** (a declared-read source) | `compositionValue` gains `{source:'booking', slotId, field: 'bookingId'\|'revision'\|'state'\|'resource'\|'start'\|'end'\|'holdUntil'}`, resolved from the owner bookings read (§3.2). If that read is unavailable, every T3 value is **unavailable** (throws), never `null` | conditions and steps of any Task on a booking owner (e.g. "Sign contract" can require a confirmed unit) |
| T4 | **Step result read** | `{source:'step', stepId, field, of?: 'result'}`: today `step` reads only the step's read-back record (`surface-composition.ts:612-613, 3191`); `of:'result'` reads the capability result (`bookingId`, `revision`, `state`, `deadline`, `0050_booking_commitments.sql:366`) | chaining any capability step (Hold → Confirm) |
| T5 | **Offer only where step 1's own precondition holds** | runtime rule, no schema: a Task is not offered when its **step 1** binds `recordId` from the page's record and step 1's operation reads back the page's own entity, and that operation's precondition does not hold on the record. Later steps and steps over other types are not evaluated (their preconditions may be made true by an earlier step, or read another type). This is exactly the set `taskOwnsCommand` covers, and restores the check the bare command made (`component-registry.ts:1365-1377, 2668-2679`) in the offer loop at `surface-composition.ts:390-410`. **Slice 3** (no booking operation carries a precondition before it) | every Task whose first step is a guarded operation on the page's record |
| T6 | **Refusal returns to the entry step** | runtime rule, no schema, opt-in by the catalog: when step 1 of a Task is refused with a code that has a `message-catalog.ts` sentence marked `returnsToEntry` (§3.5), the Task shows the sentence and returns to "1 · Enter details" keeping the inputs (and, for an availability code, re-checks the list). Any other refusal keeps today's behaviour: "The operation was refused." and "Retry same request" (`surface-composition.ts:3179-3214`) | any Task whose first step has refusals a person can fix by changing an input |

The compiler checks each key against the release (refusals in §5):
- T2's `query` is an active `booking.availability` Q2 whose resource query's entity equals the input's list
  entity, and `work` is the `hold` of a slot that owns the record's entity.
- T3's `slotId` is an active slot (or, once BOOKING-SLOT slice 2 adds slot retirement, a retired one that still
  has an active Cancel) on the surface's entity, and that entity has the bookings query of §3.2.

**Reader floors** (numbers assigned at merge, AGENTS.md §3; none is a STOP (a): each key is optional and
additive, and absence keeps historical bytes, the ADR-0047 §7 pattern):
1. **Composition floor (slice 1)**: T1, T3 and T6's catalog marks; T2 and T4 raise it again in slice 2.
2. **Bookings-read floor (slice 1)**: migration `0133` (provisional; numbered at integration) adds the live
   answer `booking.ownerLive/v1` with plain-slot `resourceId` and `deadline` (§3.2, round 3). A release whose
   record pages carry T3 requires a binary that serves `usage: {live: true}`.
3. **Booking-precondition floor (slice 3)**: a release in which any booking operation carries a non-true
   precondition requires the executor and `booking_apply` of slice 3. An older executor would ignore the
   precondition silently (`packages/runtime/src/semantic-operation-gateway.ts:1328-1360` admits structure only).

## 3. How it works

### 3.1 Customize adds the Tasks (the bindRatePlan precedent)

**`declareBookingSlot` writes the role's Tasks onto the owner's record page**, as `bindRatePlan` writes
Generate's Task (`apply/billing-binding.ts:512-552`: `recordComposition`, duplicate-ID refusal,
`RECORD_ACTION_DISPLAY_LIMIT` refusal, IDs derived from the recorded operation ID so replay never re-derives).
For role `<role>` on owner `<own>`, with `<op>` = `ns:operation.<own>_<role>`:

| Task (`ns:action.<own>_<role>_<verb>`) | Inputs (order) | Step bindings | Conditions (T3; all must hold) |
| --- | --- | --- | --- |
| **Hold {Role}** | When (T1, required); Which {Resource} (`reference` over the resource's offered list query + label field, T2) | `recordId`, `expectedRevision` (record); `arguments.resourceId` ← input; `arguments.quantity` ← literal `'1'`; `arguments.interval` ← input | `state` equals `null` |
| **Book {Role}** (§3.4, slice 2) | as Hold | step 1 = Hold as above; step 2 = `<op>_confirm` with `arguments.bookingId` / `bookingRevision` ← T4 from step 1 | `state` equals `null` |
| **Confirm {Role}** | none | `recordId`, `expectedRevision`; `arguments.bookingId` / `bookingRevision` ← T3 | `state` equals `'hold'` |
| **Cancel {Role}** | Reason (text, optional, multiline) | as Confirm, plus `arguments.reason` ← input | `state` notEquals `null`; `state` notEquals `'inUse'`; `state` notEquals `'group'` (so: hold or confirmed, `0126:231`) |

`state` is the role's live booking state (`hold`, `confirmed`, `inUse`), `null` when the role has none, or
`'group'` when the live booking on this slot belongs to an exact set or kit (`groupId` set): such a booking is
ignored by these Tasks, because a plain Confirm or Cancel of it answers `booking.groupOperationRequired`
(`0126:200`). With `'group'` no Task of the role shows and the page says "{Role} is booked with a group; change
it from the group." If the bookings read is unavailable, every condition fails (T3 throws), so **no booking
Task is offered** and the page says the sentence of §3.2.4 (permission, too-many-records or could-not-read).

At most two of the four show at a time. The Task labels are the operations' labels (`<Verb> <roleLabel>`; Book is
"Book {roleLabel}"). A role adds 4 actions, so three roles add 12. When the page would pass the limit, the slot
refuses with *"The {Owner} page already shows 24 actions; this role needs 4 more."*

**DEFECT 2's skip stays, permanently** (orchestrator amendment 2): `surface-contract.ts` (on
`packet/BOOKING-SLOT-1`, `apps/web/src/surface-contract.ts:728-742`) never compiles a `booking.commitment/v1`
unit or `booking.exactSet/v1` operation into the page's command list. Tasks read the operation catalog, so the
skip does not conflict with them, and a slot without Tasks (first-party owner, below) shows no dead buttons.

**Replay records what was written** (Finding 8). The slot's hashed choices gain two keys, under a new hash
domain so BOOKING-SLOT-1 patches replay to their own bytes:

```ts
taskIds: z.strictObject({ hold: id, book: id.nullable(), confirm: id, cancel: id }).nullable(), // null: no Tasks (first-party owner)
bookings: z.strictObject({ queryId: id, permissionId: id }),
// slotRevision = ns(slotId) + ':revision.bs_' + sha256(['booking.slot/v2', slotId, choices])
```

A `booking.slot/v1` patch (no `taskIds`, no `bookings`) replays exactly as BOOKING-SLOT-1 wrote it, with no
Tasks. **How an existing role gains Tasks:** a new member `addBookingSlotTasks {slotId, revision, choices:
{taskIds, bookings}}` (hash domain `booking.slotTasks/v1`), which the drafter proposes and the preview states
("Adds to the Rental order page: Hold, Confirm and Cancel Equipment."; Book joins in slice 2). It refuses if the
role already has every Task. Pre-tenant (ADR-0066) no tenant holds a v1 slot, so this member serves development releases only;
it is still built, because otherwise a v1 role can never be booked from a screen. `book` is `null` until
slice 2 writes it (a v2 patch from slice 1 replays without Book; the slice-2 drafter adds it through
`addBookingSlotTasks`, which then adds only Book). The rule is one sentence: *`addBookingSlotTasks` accepts a role that
lacks at least one Task, adds exactly the missing ones, and refuses a role that already has all of them: the three
Tasks Hold, Confirm and Cancel in slice 1, four with Book once slice 2 exists.*

**First-party owner** (Finding 8, NOTE 7). The Generate precedent writes onto a Customize-built
`<type>_detail` record page and refuses any other owner (`billing-binding.ts:512-516`). For booking the slot
itself stays declarable on a first-party owner (BOOKING-SLOT-1 behaviour does not change): apply writes
`taskIds: null`, mints the bookings read, and writes no Tasks. The preview says "The {Owner} page is built
in, so it gets no booking buttons. Hold, Confirm and Cancel can be used by the assistant." (slice 4). No dead
buttons appear, because the DEFECT 2 skip stays.

### 3.2 Confirm and Cancel find the current booking without an id

There is **at most one live booking per (owner record, role)**. The unique index `booking_live_owner_slot` on
`(owner_key, slot_id) WHERE state IN ('hold','confirmed','inUse') AND parent_id IS NULL AND binding->>'operation'
IS DISTINCT FROM 'recordOutage'` enforces it (`db/migrations/0088_booking_class_reservation.sql:116-117`, which
supersedes `0059_booking_fulfilment.sql:139-141`; a second Hold is `booking.slotOccupied`). For a plain unit role
neither exception applies, so "this order's Equipment booking" is well defined, and T3 reads it:

1. **The first role on an owner mints the owner's bookings read.** That is a permission `ns:permission.<own>_bookings`
   (action `read` on the owner, label "See {Owner} bookings") and a Q2 get `ns:query.<own>_bookings`
   (`booking.ownerUsage` binding, `queries.owner` = the owner get). The compiler requires exactly this, with a
   permission distinct from the owner read (`packages/canonical-model/src/booking.ts:355-400`). **These IDs are
   shared with exact sets:** this note fixes them as `<own>_bookings`, and BOOKING-SLOT §3.4/§7 (which takes the
   set's `usageQueryId` as a choice) must be amended to default that choice to the same pair. Both IDs are
   recorded in the slot's `bookings` choice (§3.1). A later role verifies them **by meaning, not bytes** (the
   DEFECT 1 lesson: permission id, action, resource; query id, tier, permission, read model).
2. **Migration `0133` (provisional, slice 1) completes the plain-slot terms** (Finding 2) **in the live answer
   only** (round 3: `booking_usage_terms` and full mode stay byte-identical; the text below up to "live-only answer"
   describes round 2's plan and is superseded where it differs). Today
   `booking_usage_terms` (`0126_booking_exact_sets.sql:472-492`) returns `resourceId` only for exact-set bookings
   and never the hold deadline. 0133 replaces it so that for **every** binding it returns `resourceId` under the
   same resource-read grant join the exact-set branch uses (`body#>>'{binding,resourceReadPermission}'`, which
   a plain `booking.commitment/v1` binding also carries, `booking.ts:239`), returns `deadline` (the fact column,
   `0050:60`) and adds the history row's `operation` to each `terms` entry (the incremental branch already
   returns it, `0062_booking_recovery.sql:190`). Reader floor 2 (§2.1). A person without the resource read gets
   no `resourceId`. **0133 also adds the live-only answer** used by item 3: a second mode of the same
   `booking.ownerUsage` read (same query, same permission, same terms function) that selects the live bookings of
   the owner from `platform.booking_commitments` and returns no history, no evidence and no cursor.

   **How live mode is selected (orchestrator ruling, option A, §8 round 3).** The full-mode function
   `platform.booking_owner_usage` requires a finite window (`0062:181`) and its `booking.ownerUsage/v1` answer has
   callers (billing), so neither changes. The migration adds a **new** SQL function
   `platform.booking_owner_live(release, fence, query_id, record_id)`. It runs the same owner and permission check
   (`north_star_internal.booking_usage_owner`) and the same terms function (`booking_usage_terms`) as full mode.
   A caller selects it with the query argument **`usage: {live: true}`**: a strict branch beside the window shape in
   `packages/postgres-provider/src/booking-owner-usage.ts`, which dispatches to the new function. The answer is
   versioned **`booking.ownerLive/v1`**: `{schemaVersion, asOf, ownerRef, ownerScope, bookings[]}`, where each
   booking is the terms of one live fact (the predicate of `booking_live_owner_slot`, at most one per role,
   `0088:116-117`) plus `resourceId` (under the resource read grant, for plain and set bindings alike) and
   `deadline`. It has no cursor, no history, no evidence and no `operation` key. Because the terms are completed
   inside the live function, `booking_usage_terms` itself is unchanged, so full mode's answer stays byte-identical
   and an empty or missing window still refuses `booking.invalidUsageWindow` exactly as before. The minted query
   `<own>_bookings` is the same query with the same permission; its definition does not change to carry live mode.
3. **When the record page renders** and some Task on it uses T3, the runtime reads `<own>_bookings` once for the
   record (shared by every Task of the page) and asks for the **live-only answer** that migration `0133` adds
   (item 2). It does **not** use the exact-set screen's full-mode read (`surface-runtime.ts:5842-5872`,
   `currentGroups`) for this. Full mode refuses with `booking.usageLimit` once the record has more than 4,096
   history rows, whatever the window (`0062:202-203`), or more than 512 bookings in the window (`0062:221`), and
   with the window `1900-01-01` to `9999-12-31` that is every booking the record ever had. A long-lived owner (a
   standing contract booking a van daily with two roles) passes 512 in under a year, and its live booking could then
   never be confirmed or cancelled from the page, because the bare buttons are gone for good (§1) and Cancel's
   booking id comes from this read. **The live-only answer** returns the bookings that are live now (state `hold`,
   `confirmed` or `inUse`, `parent_id IS NULL`, not a `recordOutage`), the same set the unique index
   `booking_live_owner_slot` allows at most one of per role (`0088:116-117`). It is therefore bounded by the number
   of roles on the owner, needs no window, no page size (the full-mode `page_size` of 128 is validated but unused
   in full mode, `0062:182, 200`) and no history scan, so no past-bookings or history count can refuse it. It
   goes through the same owner check (`booking_usage_owner`, the query's permission) and the same terms function as
   full mode, so it needs no new permission. It keeps, per slot: `bookingId`, `revision`, `state`, `groupId`,
   `resourceId`, `agreed`, `deadline`. `resource` resolves to the unit's title through the slot's resource get,
   under the person's own read. **Hold, Confirm and Cancel take their booking id from this answer** (also the
   assistant, §3.8), so a busy record never loses its buttons. Narrowing the full-mode window is not a fix: the
   4,096-row cap stays and a far-future booking is missed.
4. **Unreadable is unavailable, and each cause has its own sentence** (Finding 6). Only all-permission roles
   receive `<own>_bookings` (DEFECT 3). If the live-only read cannot be had, every T3 value is unavailable: no
   booking Task is offered (not even Hold), and the page says one of:
   - a real permission refusal (the person lacks `<own>_bookings`): **"You cannot see this {Owner}'s bookings."**
     This sentence is used for nothing else;
   - `booking.usageLimit`: **"This {Owner} has more booking records than can be shown here, so booking is switched
     off on this page. Ask your administrator."** (The live-only answer cannot reach it in practice; the sentence
     exists because the code can be raised, and so that a limit is never reported as a permission problem.);
   - any other failure: **"This {Owner}'s bookings could not be read just now. Try again."**

   `state` is `null` only when the read succeeded and no live booking exists.
5. **No unit, no card.** Confirm's and Cancel's review, and the assistant's card (§3.8), **refuse to render**
   when the unit's title cannot be shown (no `resourceId`, or the resource get is denied): "You cannot see which
   {Resource} this booking holds, so it cannot be confirmed here." This closes the read's scenario (B confirming
   A's hold on U-9 while meaning U-7).
6. **The review pins what the person saw.** The Task's prepared plan captures `bookingId` and `revision` at
   review (the plan already freezes inputs and display copy, `surface-composition.ts:2969-2990`). Confirm
   sends that revision. If another person's later ChangeInterval moved the booking in between, Booking answers
   `booking.staleRevision` (`0126:218`); if it expired or was cancelled, `booking.closed` (`0126:215-217`, checked
   first). Nothing is confirmed blind (control S3).

Slice 1 starts with a test that pins the live answer's shape for a plain slot (`booking.ownerLive/v1`: `revision`,
`state`, `groupId`, `resourceId`, `agreed`, `deadline`; no `operation`, no cursor) and its selection by
`usage: {live: true}`. **"The hold ran out" is decided without history** (check-3 N2): Confirm's review pins the
booking's `deadline`; a `booking.closed` refusal whose time is at or after that pinned deadline gets the ran-out
sentence, any other `booking.closed` gets the "already {state}" sentence. No full-mode read is made to tell them apart.

### 3.3 Availability before Hold (T2, slice 2)

- **Order.** *When* comes before *Which*. Until the hours are valid, the picker says "Choose the hours first
  to see which units are free." Without JavaScript, "Find free units" re-renders the entry step (the Task's
  existing edit loop). With JavaScript, the list refreshes on change. Both are progressive enhancement
  (FORMS-UX §4).
- **The read.** Each page of the resource list (16 rows) is checked with one call to `<res>_availability`:
  the first row is the anchor, the other 15 go in `among` (`BOOKING_AVAILABILITY_MAX_AMONG = 15`,
  `booking.ts:40`). The call also passes `from`/`until` (the interval resolved against the tenant calendar),
  `quantity: '1'` and `work: {operationId: <op>_hold, recordId, companyId}`, so blocks and eligibility for
  *this* order apply (`packages/postgres-provider/src/booking-availability.ts:17-31, 66-130`).
- **What each row says** (from `available`, `fits`, `blocked`, `conflict`, `segments`, built in
  `db/migrations/0091_booking_resource_eligibility.sql:29-65`): **Free**, **Busy until {time}** / **Busy for part of
  these hours**, **Marked Down** (blocked), **Not allowed for this order** (ineligible). Every readable row is
  listed, and only Free rows can be chosen (owner Q5). **A unit the person cannot read is never listed** (control
  A11). The answer's `omitted` count is shown as "{n} units you cannot see are not listed".
- **Review re-check.** The review step asks again for the chosen unit and says "Excavator U-7 is free for
  these hours" or "is no longer free; choose again". This works like `stockImpacts` ("After you post",
  `schemas.ts:994-1016`) and is advisory. The Hold itself is the only authority, and it refuses an overlap with
  `booking.noLongerAvailable`.
- **Without the availability grant.** If the person lacks `<res>_availability`, the picker lists units with no
  status and says "You cannot see which units are free; Hold still checks for you." This applies only to a
  person who can read the bookings (§3.2.4): without the bookings read no booking Task is offered at all.
- **Slice 1** has the picker without statuses (a plain `reference` input).

### 3.4 The interval control (T1), Hold time and Book

- Two `datetime-local` fields, **Start** and **End**. Under them is one line: "Times are in {zone name}, the
  business calendar." `{zone name}` is the IANA name of the tenant calendar (`platform.inventory_tenant_calendars`,
  `0126:145-146`), never "company time". The value is wall time in that zone (the shape booking takes, see
  `test/postgres/booking-slot-customize.test.ts:25-29` on `packet/BOOKING-SLOT-1`). Resolution reuses
  `resolveTypedEntry` (as the exact-set screen does at `surface-runtime.ts:6182-6200`). In a daylight-saving
  overlap the person is asked "Which 01:30?" with the two offsets, and it **never picks one silently** (control
  S6). In a gap the person is told "02:30 does not exist on that day". End must be after Start. Grain is `time`
  only in v1 (owner Q7).
- **The server never picks an offset either** (Finding 7): `booking_boundary` requires exactly one match and
  answers `booking.unresolvedBoundary` otherwise (`0050_booking_commitments.sql:126-141`), so an API or assistant caller that omits an offset in an
  overlap is refused, not guessed. S6 guards the widget only.
- **Hold's result.** Slice 1 has no T4, so the Hold result says "{Role} held. Confirm it before the hold runs
  out." The Confirm review states the deadline from T3 (`holdUntil` ← 0133's `deadline`): "held until 10:15".
  Slice 2 (T4) adds "Held until 10:15 (holds last 15 minutes)" to Hold's own result.
- **Book {Role}** (slice 2) = Hold then Confirm in one review and one press. The owner's contract-time ruling
  (§11.3) makes this the usual path for rental, because a hold that has to outlive a signature cannot. Confirm is
  `humanRequired`, so the Task issues the person's grant at confirm, as for any confirmed step
  (`surface-composition.ts:3155-3161`). Hold does not move the owner revision, so step 2 is not stale by
  construction. If step 2 refuses, step 1's hold stands and the result says so ("Equipment is held, but not
  confirmed: {sentence}. Confirm or cancel it from the order."). T6 does not apply to step 2.

### 3.5 Refusals in plain words (T6)

Booking returns codes, and the web layer has no sentence for any of them today. The exact-set screen shows one
generic line (`surface-runtime.ts:6111`), and a refused Task step throws a fixed "The operation was refused." and
offers only "Retry same request" (`surface-composition.ts:3179-3214`). Slice 1 adds a row per code to
`apps/web/src/message-catalog.ts`. Rows marked **E** return to the entry step keeping the inputs (T6; for an
availability code the list is re-checked). `{Unit}` is the unit's title, `{Owner}` the record type label,
`{Role}` the role label.

| Code (source) | Sentence | Then |
| --- | --- | --- |
| `booking.noLongerAvailable` (`0126:242`) | "{Unit} was taken for part of these hours while you were choosing. Choose another unit or other hours." | E, list refreshed |
| `booking.closed`, booking's last history `operation` is the expiry (`0053_booking_authority.sql:352`) | "The hold on {Unit} ran out at {time}. Hold it again." | Task re-reads; Hold/Book return |
| `booking.closed`, otherwise (`0126:215-217`) | "This booking was already {state} by someone else. Nothing was changed." | Task re-reads |
| `booking.staleRevision` (`0126:218`) | "This booking changed since you opened it. It is now {state}; check it and try again." | Task re-reads |
| `booking.staleOwnerRevision` (`0126:112`) | "This {Owner} was changed since you opened it. Reload it and try again." | — |
| `booking.slotOccupied` | "This {Owner} already has a {Role} booking. Confirm or cancel it first." | Task re-reads |
| `booking.groupOperationRequired` (`0126:200`) | "This {Role} booking belongs to a group. Change it from the group." | Task re-reads |
| `booking.invalidState` (`0126:219, 231`) | "This booking is already {state}; there is nothing to {verb}." | — |
| `booking.unresolvedBoundary` (`0050:141`) | "{time} happens twice or not at all on that day in {zone name}. Choose the time again." | E |
| `booking.resourceBlocked` (BOOKING-SLOT slice 2) | "{Unit} is marked {state} and cannot be booked." | E, list refreshed |
| `booking.resourceIneligible` (BOOKING-SLOT slice 2) | "{Unit} is not allowed for this {Owner}." | E, list refreshed |
| `booking.endpointUnavailable`, `booking.calendarChanged` | "Those times do not fit the business calendar. Check Start and End." | E |
| `booking.ownerStateNotAllowed` (new, slice 3, §3.6) | "{Role} can be booked only while this {Owner} is {states}." | — |
| `booking.approvalRequired` | "This needs your confirmation; open the task again and confirm." | — |

A stale owner revision is always `booking.staleOwnerRevision`, never `booking.ownerStateNotAllowed`: the owner
revision is compared before the state (§3.6).

### 3.6 When booking is allowed: the business decides (NOTE 11, slice 3)

A new Customize member **`limitBookingStates`** sets when each role may book:

```ts
export const BookingStatesPatch = z.strictObject({
  kind: z.literal('limitBookingStates'),
  slotId: id,
  revision: id,              // ns:revision.bst_<sha256(['booking.states/v1', slotId, choices])>
  choices: z.strictObject({
    stateField: id,          // the owner's lifecycle state field (offered)
    states: z.array(id).min(1).max(20), // offered states of that machine; Hold, Book, Confirm and ChangeInterval
  }).nullable(),             // null retires the limit: booking open in every state again
});
```

It is a separate member. **The role's revision never carries the state rule**: the role's choices have no
state key (orchestrator amendment 1; the BOOKING-SLOT-1 fix round's `availableInStates` key is removed before
that packet merges, pre-tenant, with no revision published). A role's choices are hashed into its permanent
revision, so a business that changes *when* it books would otherwise need a new role key and a new billing
subject. As a rule member it is retired and re-declared, as `declareResourceBlock` is. Examples: rental books in
Reserved; repair books in Scheduled and In progress; the handyman visit in Scheduled. **Cancel is never
limited.** A booking can always be released, the recovery rule of BOOKING-SLOT §5 (control C1).

Enforcement is server-side, so the assistant and any API caller obey it, not only the button:
1. **Apply** writes `precondition` on the role's `hold`, `confirm` and, when the role has one, `changeInterval`
   operations: any-of `statePrecondition(stateField, s)` (the helper Customize lifecycles already use,
   `packages/customization/src/apply/lifecycle.ts:190-193`). It never writes one on `cancel`. **A role widened
   later inherits the limit**: any member that adds an operation to a limited role (e.g. BOOKING-SLOT slice 2's
   ChangeInterval) writes the active limit's precondition on it in the same apply. Retiring the limit (`null`)
   writes the precondition back to `true` on each.
2. **Compiler.** Today `booking.ts:664-671` refuses every booking operation with a non-true precondition. Slice 3
   admits exactly one shape: an any-of of state equalities over the owner's own active lifecycle field, on
   `hold`/`confirm`/`changeInterval` of `booking.commitment/v1`. A listed state later retired from the machine is
   refused, naming the rule: "The Equipment booking rule lists Reserved, which the Rental order lifecycle no
   longer has. Change the rule first." (control C3). A precondition on `cancel` stays refused.
3. **Where the check runs** (Findings 3 and 4, and round 2 item 1). The gateway only checks that a precondition
   is well formed (`semantic-operation-gateway.ts:1328-1360`), so today an admitted precondition would be
   **silently ignored** (control S1). An exact set or kit never reaches `booking_apply`'s own receipt lookup: its
   root returns into `booking_apply_kit` at `0126:29`, before the receipt lookup (`:101-105`) and the owner-revision
   check (`:110-112`), and `booking_apply_kit` has its own receipt lookup (`:341-345`) and reads each member's
   owner row separately (`:383-385`), where members may sit on different owner records. So the check is placed in
   **both** functions, **in SQL, from the pinned catalog**. The executor passes nothing new: receipts and approval
   grants keep their bytes, and no check can run before a receipt.
   - The release's operation catalog already carries each operation's `precondition`: `booking_apply` loads the
     operation as `op` (`0126:22-26`) and `booking_apply_kit` loads every member operation as `member_op`
     (`:274-276`). A catalog operation carries `precondition` (`schemas.ts:2846, 2856`), and the one shape slice 3
     admits is an any-of of `fieldComparisonPredicate` `equals` with a `textValue` state id on the owner's
     lifecycle field (`statePrecondition`, `packages/customization/src/apply/editor.ts:191-203`). SQL finds the
     owner column of that field in the storage target by `canonicalFieldId` (the precedent is
     `0057_billing_publication.sql:89-90`). A precondition of any other shape that is not `true` answers
     `booking.unsupportedBinding` (the existing code, `0126:28`), so an unevaluated precondition is never silently
     skipped. A root's own precondition is `true`; its members' are the roles' own (`booking.ts:664-672`).
   - **`booking_apply` (single role, migration provisional `0134`).** After the prior-receipt lookup (`0126:101-105`)
     and after the owner-revision check (`:110-112`), it reads the owner row **`FOR SHARE`** (the two reads at
     `:109-111` are plain today) and tests the operation's own precondition against the same row image.
   - **`booking_apply_kit` (exact set and kit, same migration).** After the receipt return (`:341-345`) and, for
     **each member**, after that member's own owner-revision check (`:383-385`), it reads that member's owner row
     `FOR SHARE` (members' owner records may differ, so each is checked at its own row, not "the same row") and
     tests that member operation's precondition from `member_op`. The first member that fails refuses the whole
     set with `booking.ownerStateNotAllowed`, and the `BEGIN` block of `:354` rolls back every proposed change. The
     check applies to `hold` and `confirm` members; a `cancel` member is never limited (C1).
   - Both refuse `booking.ownerStateNotAllowed`. So a retry of a committed request, single or set, returns its
     receipt even after the order moved on (S7), a revision mismatch is always `booking.staleOwnerRevision` (§3.5),
     and a transition cannot commit between the state read and the booking (S2).
   - **If the SQL cannot read the state field** (it is derived, not stored) the compiler refuses that field for a
     limit (§7), so no executor-passed list is needed as a fallback. If slice 3 finds the catalog read does not hold,
     the fallback is the original design: the executor resolves each member's precondition and passes the list
     outside the hashed `input`, and `booking_apply_kit` still checks it after the receipt, at each member's own owner
     read. It is never done in the executor before the receipt.
4. **Buttons.** T5 hides Hold/Book/Confirm outside those states with no extra Task condition, because step 1's
   operation carries the precondition.
5. **Placed popups.** A popup's contract version digests the operation's precondition
   (`canonical-model/src/popup-actions.ts:188, 305`), and a stale contract version fails compilation ("The
   operation contract changed.", `:343`, via `surface-workspace.ts:111-116`). So `limitBookingStates` (declare or
   retire) **refuses while an active popup targets the role's Hold or Confirm Task**: "The 'Reserve excavator'
   button uses Hold Equipment. Remove or re-place it after this change." The drafter proposes the re-placement
   as the next change (control C6).

### 3.7 How Customize offers it

- **Preview** (`packages/customization/src/render.ts`, BOOKING-SLOT-1 sentences plus these):
  "Adds to the Rental order page: Hold, Book, Confirm and Cancel Equipment." and "New permission: See Rental order
  bookings. Roles with every permission receive it; no other role does; people without it see no booking
  buttons." The second uses the DEFECT 3 wording. For a state limit: "Equipment can be held, booked, confirmed
  and moved only while a Rental order is Reserved. Cancel is always allowed."
- **Drafter** (`ai-draft-kinds.ts`): `limitBookingStates: {action:'limit', slotId, states:[labels]} | {action:'open', slotId}`
  and `addBookingSlotTasks: {action:'add', slotId}`. Guidance: "Say when this role may be booked: the owner
  record's states. Cancel is always allowed." Targets list each role's owner lifecycle and its states. Eval case
  BS06: "Equipment is booked only once the rental order is Reserved."
- **Popup block.** Hold, Confirm and Cancel appear in `popupOptions` (single step, system bindings), so the owner
  may relabel and place one ("Reserve excavator"). Book has two steps and stays a Task only. **`availablePopups`
  is taught the declared-read source** (Finding 5): a Task condition whose value is not a record field is
  resolved by the same resolver the composition uses (for T3, the owner bookings read of §3.2, read once per
  record render and shared), and fails closed only when that read is unavailable. Today it drops such popups
  (`runtime/src/popup-actions.ts:44-49`), so "Reserve excavator" would be offered in Customize and never shown
  (control C5). Prefilling the hours from the order's own Start/End fields is owner Q8.

### 3.8 The assistant (slice 4)

**Decision: teach the planner a flat form and keep one wire shape.** Flattening the executor's arguments
would change the `booking.commitment/v1` call contract, which the UI Task, the executor's key list
(`booking-capability-executor.ts:65-68`), `booking_apply`, the exact set and the frozen goldens all share. The
model gets flat arguments instead, and the host builds the nested ones.

- **Hold.** For a `booking.commitment/v1` `hold`, `#planStep` (beside the exact-set branch, `session.ts:1924-1930`)
  accepts the strict flat object `{resourceId: uuid, start: 'YYYY-MM-DDTHH:mm', end, startOffsetSeconds?,
  endOffsetSeconds?}`. It builds `{resourceId, quantity:'1', interval:{kind:'time', start, end, ...}}`. Ambiguous
  or missing local times are refused with a question to the person, never resolved silently. The plan check
  asks `<res>_availability` for that unit and those hours (advisory).
- **The plan card is rendered from the built wire arguments** and prints: the unit's title (refuses to render
  without it, §3.2.5), both times **with their offsets when given**, the tenant calendar zone **by name**, and
  the pinned owner revision's state. Example: "Hold Equipment on RO-1042 (Reserved): Excavator U-7, Mon 14 Dec
  08:00 – Wed 16 Dec 17:00 (Europe/Berlin), free now; a hold lasts 15 minutes". So what the person approves is
  exactly what is sent (control S5, over every wire key).
- **Hold and Confirm in one plan** are refused ("Hold first; confirm once the hold exists"), because Confirm has
  no booking id when the card is drawn, **except as the Book pair**: a Hold step followed by a Confirm of the
  same role on the same record, which the planner binds as Hold's result → Confirm, and whose card says
  "Hold and confirm Excavator U-7 … in one approval; the confirm uses the hold just made."
- **Confirm / Cancel.** The model passes `{}` (Cancel: optional `reason`). The planner resolves the role's live
  booking through `<own>_bookings` under the person's grants, as T3 does (set bookings ignored), and pins
  `bookingId` and `bookingRevision`. With no live booking it answers "RO-1042 has no held Equipment"; with the
  read unavailable, the sentence of §3.2.4 for its cause (permission, too many records, or could not read). The
  booking id comes from the live-only answer. The card names the unit, hours and state.
- **Child reads.** `#children` takes, for each declared child relation, the set of child rows and revisions the
  capability will act on, so the plan goes stale if a child line is added or changed after approval
  (`session.ts:1545-1585`). A booking operation has no child relation: it acts on the owner record (pinned by
  `expectedRevision`) and the booking (pinned by `bookingRevision`), and Booking rechecks both under its locks.
  So the snapshot protected nothing for booking, and the coverage table cannot list customer-derived operation
  names anyway. Slice 4 widens the exact-set skip (`session.ts:1536-1542`) to every `booking` binding.
  `capability-children.ts` is unchanged.
- **Who confirms (owner rule, NOTE 8).**
  - Hold is tier `o1`, and `operationRisk` classes every `o1` step `needsYes` (`packages/operations-agent/src/risk.ts:66`).
    So an assistant Hold runs only after the person approves the plan that names unit and hours.
  - Confirm and Cancel are `humanRequired`. The gateway receives a grant only for an approved step
    (`session.ts:2398-2405`), matched on the exact input (`0126:94-99`), and the executor verifies and attests it
    (`booking-capability-executor.ts:257-283`).
  - E2's assertions flip from "cannot plan" to these facts (§4, A6).

**Hold's confirmation: keep `confirmation: 'none'` (owner Q1).** In the app the person's own press after
the review is the act, and the review is always shown because Hold is `o1` (`surface-composition.ts:79-99`). In
the assistant, the person's plan approval is the yes. A hold is temporary and releases itself within the
resource's hold time (at most 24 h). Making it `humanRequired` would add an approval-attest row per hold and
change the slot golden (BOOKING-SLOT §3.2 writes `'none'` for hold).

## 4. Test plan

Tests: **U** = `test/unit/booking-slot-ui.test.ts`, **P** = `test/postgres/booking-slot-ui.test.ts`, **B** =
`test/browser/booking-slot-ui.spec.ts` (Playwright, `--trace off`), **E2** = `test/agent/booking-slot-assistant.test.ts`
(existing, assertions flip). Controls exist only for silent-harm claims this packet's code guards. Each mutation
must keep reading what the guard reads and kill exactly the named assertion.

| ID | Claim | Test · named assertion | Expected-red control |
| --- | --- | --- | --- |
| S1 | A Hold or Confirm outside the allowed states is refused on every channel (slice 3) | P · `API hold of a Draft order is booking.ownerStateNotAllowed` | `booking_apply` still reads the owner's state but ignores the outcome → the hold succeeds → red |
| S2 | The state check cannot race a transition (slice 3), single role and each set member | P · `transition between check and write answers staleOwnerRevision or waits`; set form: `transition of one member's owner between check and write answers staleOwnerRevision or waits` | drop `FOR SHARE` on the owner read (state still read), in `booking_apply`, and separately in `booking_apply_kit` → injected transition commits between read and write, booking succeeds on a Draft order → red |
| S3 | Confirm acts only on the booking the person reviewed (slice 1) | P · `confirm after a concurrent change is booking.staleRevision` | Task re-reads `revision` at submit instead of the pinned review value → red |
| S4 | A role's bookings read is read-only and distinct (slice 1) | U · `bookings query permission is the minted read, distinct from the owner read` | mint `<own>_bookings` under the owner's own read permission id → red |
| S5 | The assistant sends exactly what the person approved (slice 4) | E2 · `every wire key of a planned hold equals the approved card`, scripted in a daylight-saving overlap with the offset supplied | planner drops `startOffsetSeconds` when building `interval` → red |
| S6 | An ambiguous local time is never resolved silently by the widget (slice 1) | U · `daylight-saving overlap asks which offset` | interval input defaults to the first offset → red |
| S7 | A retry of a committed confirm returns its receipt after a transition (slice 3), single role and set | P · `retry of a committed confirm after a transition returns the receipt`; set form: `retry of a committed set confirm after the visit moved on returns the receipt` | state check moved before the receipt lookup, in `booking_apply`, and separately in `booking_apply_kit` → `ownerStateNotAllowed` → red |
| S8 | An exact set cannot bypass a role's limit (slice 3) | P · `set hold of a Draft visit is refused`; `set member on another owner record is checked at its own row` | `booking_apply_kit` checks the root's precondition only → set hold succeeds → red |
| S9 | Confirm never shows a booking without its unit (slice 1) | U · `confirm review without a readable unit title does not render` | review falls back to hours only → red |
| S10 | Unreadable bookings offer no booking Task (slice 1) | U · `without the bookings read no Hold, Book, Confirm or Cancel is offered and the page says so, with the sentence for its cause` | unavailable read resolves `state` to `null` → Hold offered → red |
| C1 | Cancel is never blocked by a limit (slice 3) | P · `cancel of a confirmed booking succeeds outside the allowed states` | apply writes the precondition on `cancel` too (compiler admission widened to match) → red |
| C2 | Retiring a limit reopens booking (slice 3) | P · `after the limit is retired a Draft order can be held` | retire leaves the precondition on `hold` → red |
| C3 | A listed state later retired is refused by name (slice 3) | U · `rule listing a retired state is refused, naming the rule` | — (refusal announces itself) |
| C4 | Every Task offered before is offered after (slice 3) | U · `every Task offered on the shipped release's record pages before T5 is offered after` over `apps/web/release/app.authored.json` | T5 evaluates every step's precondition → "Counter sale", "Ship lines" vanish → red |
| C5 | The owner's placed booking button shows (slice 1) | U · `placed Reserve excavator popup is available when no booking is live` | `availablePopups` keeps refusing non-record conditions → red |
| C6 | A state limit with a placed popup is refused by name (slice 3) | U · `limitBookingStates with a placed Hold popup is refused naming the button` | — (refusal announces itself) |
| C7 | T6 changes only catalog-marked refusals (slice 1) | U · `a non-booking Task's refused step keeps 'Retry same request'` | — (regression) |
| C9 | A busy record still offers Cancel (slice 1) | P · `a record with more than 512 past bookings, and one with more than 4,096 history rows, still offers Cancel (and Confirm of a live hold)`; U · `a usage-limit answer says so and not "You cannot see"` | T3 reads the full-mode window instead of the live-only answer → `booking.usageLimit` → no Cancel → red |
| C8 | A widened role inherits the limit (slice 3) | P · `changeInterval added to a limited role is limited` | — (regression) |
| A1 | Tasks run booking operations; no bare command | U · `record page offers Hold Task, no bare Hold command` | — |
| A2 | Confirm and Cancel find the booking with no id typed, also on a member-built role | P · `confirm and cancel resolve the order's live booking per role`, plus a role built by the member path; one-live-booking per role | — (SQL refuses another owner's booking, review NOTE 6; regression only) |
| A3 | Availability statuses | P · `picker marks free, busy, down and ineligible for this order` | — (advisory; Hold is the authority) |
| A4 | Every booking code has a sentence | U · `every booking refusal has a plain sentence` (incl. closed-expired: `confirm after expiry says the hold ran out`) | — |
| A5 | Book = Hold then Confirm, one review | P · `book holds and confirms; a refused confirm leaves the hold and says so` | — |
| A6 | Assistant rule | E2 · `hold runs only after plan approval; confirm and cancel carry a person's grant; hold+confirm only as the Book pair` | — (`risk.ts` and gateway, regression only) |
| A7 | Five businesses, renamed | U · `tasks per role for rental, repair, distribution, logistics, handyman; labels follow renamed roles` | — |
| A8 | Rental walkthrough on a screen | B · `staff hold, confirm and cancel Excavator U-7 on a rental order` | — |
| A9 | Handyman | B · `visit books a van and two installers; a busy installer is not choosable` | — |
| A10 | Replay | U · `a booking.slot/v1 patch replays to its bytes with no Tasks; addBookingSlotTasks adds them` | — |
| A11 | T2 never lists an unreadable unit | P · `picker omits a unit the person cannot read and counts it` | — (`booking-availability.ts` re-reads under the caller's grants; regression) |

S2 and A6 now have their controls or their stated regression role. S2 assumes a lifecycle transition moves the
owner revision; slice 3 starts by pinning that with a test.

## 5. Slices

| # | Slice | Delivers | Depends on |
| --- | --- | --- | --- |
| 1 | **Hold, Confirm, Cancel from the page** | T1, T3, T6; migration `0133` (plain-slot `resourceId`, `deadline`, history `operation`, and the live-only answer) and reader floors 1-2; `declareBookingSlot` v2 writes the Tasks (Book `null`) and mints `<own>_bookings`; `addBookingSlotTasks`; `availablePopups` declared-read source; picker without status; refusal sentences; no "Held until" in Hold's result. S3, S4, S6, S9, S10, C5, C7, C9, A1, A2, A4, A7, A8 (without statuses), A10 | BOOKING-SLOT-1 on `main` (its fix round keeps DEFECT 2's skip permanently and has no state key); FORMS-UX-1 slice 1 merged first or rebased onto |
| 2 | **See who is free; Book** | T2 statuses and review re-check; T4, the Book Task and "Held until" in Hold's result. A3, A5, A9, A11 | 1; the `resourceBlocked`/`resourceIneligible` rows and T3's retired-slot case need **BOOKING-SLOT slice 2** (retirement, blocks), which lands first |
| 3 | **When booking is allowed** | T5; `limitBookingStates` (patch, apply incl. `changeInterval` and inheritance, preview, drafter, refusal code, three registrations as in BOOKING-SLOT §4), compiler admission, the state check in `booking_apply` and `booking_apply_kit` read from the pinned catalog (migration `0134`, provisional), reader floor 3. S1, S2, S7, S8, C1-C4, C6, C8 | 1; serializes with BOOKING-SLOT slice 2 (both mount booking operations) |
| 4 | **Assistant** | flat Hold, Book pair, booking resolution for Confirm/Cancel, child-read widening, plan card. S5, A6 | 1 (3 for state refusals in plans) |

Slice 1 test it yourself (< 10 min): `node --import tsx --test test/unit/booking-slot-ui.test.ts`; then `corepack pnpm dev`,
build Equipment and Rental order (company-owned) and ask "Each rental order books one equipment unit". Publish,
open an order as Admin, press Hold Equipment, enter Mon 08:00 to Wed 17:00, pick U-7, Hold. Then Confirm (the
review shows "Excavator U-7 · … · held until …") and Cancel. A second order's Hold of U-7 for overlapping hours
gives the noLongerAvailable sentence and returns to the entry step with the hours kept.

**Coordination with FORMS-UX-1.** This packet adds controls and does not restyle any. T1's two fields, T2's
picker and the Reason box render through the field anatomy FORMS-UX-1 slice 1 introduces (one `form-field`
wrapper, label, hint, error; FORMS-UX §3 slice 1). No CSS changes. Status words are text, not new colour tokens.
Before building, grep the class names FORMS-UX §4 lists as pinned by tests. The Task dialog itself
(`composition-task-*`) is outside FORMS-UX's scope and keeps its markup.

## 6. Owner questions (each with a recommended answer and the design read's verdict)

1. **Should Hold need a per-step confirmation from the person, as Confirm does?** *Recommended: no.* The
   review step plus the press in the app, and plan approval in the assistant, are the person's yes. A hold
   expires by itself (§3.8). **Read: SAFE** (matches BOOKING-SLOT §12 ruling 6).
2. **Offer "Book {Role}" (hold and confirm in one press) beside Hold?** *Recommended: yes.* Your contract-time
   rule makes it the usual rental path. Hold stays available for counter use. **Read: SAFE once Findings 2 and 4
   are in** (both are, §3.2.5 and §3.6.3).
3. **Is "when booking is allowed" a separate setting (a rule) rather than part of the role?** *Recommended: separate.*
   Then changing it never needs a new permanent role name (§3.6). **Read: SAFE and preferred**; the role key is
   removed from the BOOKING-SLOT-1 fix round before it merges (Finding 9).
4. **One list of states for Hold, Book, Confirm and ChangeInterval, with Cancel always allowed?** *Recommended:
   yes.* Split per action only when a business asks. **Read: SAFE with Finding 3** (sets and ChangeInterval
   covered, §3.6) **and the Cancel control** (C1).
5. **Busy units in the picker: hidden, or shown and not choosable?** *Recommended: shown with the reason
   ("Busy until Tue 12:00", "Marked Down"), not choosable.* **Read: SAFE.**
6. **Who sees free/busy and the order's bookings?** *Recommended:* walk through with Admin now, because the
   minted reads reach only all-permission roles (DEFECT 3); anyone else sees "You cannot see this {Owner}'s
   bookings" and no booking buttons (§3.2.4; that sentence is for a permission refusal only). Build the generic "give this permission to a role" member once,
   shared with BILLING-BINDINGS §7, as its own packet before the first non-Admin user. **Read: SAFE only with
   Finding 6** (now in); otherwise unsafe for any non-Admin who can edit the order.
7. **Day bookings (whole days, no hours)?** *Recommended: hours only in v1.* **Read: SAFE.**
8. **Prefill the hours from the order's own Start/End fields?** *Recommended: yes, later,* as a default offered
   through the popup block, which the person can still change (a slice after 4). **Read: SAFE after Finding 5**
   (now in slice 1).
9. **Handyman "all three or none" in one press?** *Recommended:* the exact set (BOOKING-SLOT slice 4). Until
   then, one Task per role. Later, move the exact-set screen onto the same Task block (T1-T3). **Read: SAFE with
   Finding 3** (members' limits enforced, S8).
10. **A built-in (first-party) record type as owner gets no booking buttons in v1** (§3.1): its page is not
    Customize-built. *Recommended: yes;* the assistant can still book (slice 4), and a first-party page gains
    Tasks when its module adds them. (New with the amendments; no read verdict.)

## 7. Not verified in this lane

Whether a lifecycle transition moves the owner revision (S2 rests on it; slice 3 pins it first). Whether
SQL can map the state field to an owner column from the pinned storage target and evaluate the admitted
any-of shape (slice 3 starts by pinning it; if the state field is not stored, the compiler refuses that field for
a limit, and the executor-passed list of §3.6.3 is the fallback). Whether `booking_apply_kit`'s `FOR SHARE` on
several owner rows can deadlock with a transition's own locks (unread; S2's set form tests it). The expiry operation's exact `booking_history.operation` value (A4
pins it). Whether an existing Admin member receives a newly minted permission under sealed role versions.
`booking_record_change`, the kit path and `platform.booking_availability`'s SQL were not read. No screen
walkthrough was run (cloud lane). All citations were read on the branches named in the header.

## 8. Design read amendments

Each finding was checked against the code before applying; none was found wrong. Refinements are noted.

| Finding | Verified at | Change in this note |
| --- | --- | --- |
| 1 T5 removes shipped Tasks | offer loop `surface-composition.ts:390-410` uses only `previewTaskEligibility`; bare-command check `component-registry.ts:1365-1377, 2668-2679` | T5 applies only to step 1 bound to the page's own record and type (§2.1); moved to slice 3; control C4 over the shipped release |
| 2 Confirm/Cancel cannot show the unit | `0126:472-492` gives `resourceId` only for `exactSet`, no deadline; plain bindings carry `resourceReadPermission` (`booking.ts:239`); window required `0062:181`; index `0088:116-117` | migration `0133` in slice 1 with reader floor 2 and a stated window (§3.2.2-3); Confirm/Cancel/card refuse without the unit title (§3.2.5, S9); index citation corrected |
| 3 sets bypass the limit; ChangeInterval open | `booking.ts:664-672`; `booking-capability-executor.ts:147-226`; gateway `:1328-1360` structure only | every member's precondition is checked in `booking_apply_kit` (§3.6.3, S8; round 1 had it in the executor, replaced by round 2 item 1); limit written on ChangeInterval; widened roles inherit (C8); reader floor 3 |
| 4 state check before the receipt | `0126:101-105` receipt returned before the owner-revision check `:110-112`; gateway calls `prepareAuthorization` at `:1462` | check runs in `booking_apply` and `booking_apply_kit` after the receipt and the owner-revision check (§3.6.3, S7, set form); mismatch is always `staleOwnerRevision` (§3.5) |
| 5 popup block needs a change | `runtime/src/popup-actions.ts:44-49`; contract digest `canonical-model/src/popup-actions.ts:188, 305`; mismatch fails compile `:343` | `availablePopups` resolves declared-read conditions (§3.7, C5); effect of a limit on a placed popup stated (refuses by name) and tested (§3.6.5, C6). Refinement: the traced effect is a compile refusal, not a silently dead button |
| 6 unreadable vs none | `holds()` fails closed `surface-composition.ts:626-636`; `0126:200, 231` | unreadable = unavailable, page sentence (§3.2.4, S10); T3 ignores set bookings via `'group'` (§3.1); Cancel = hold or confirmed; permission label "See {Owner} bookings" |
| 7 wrong codes; sixth extension | `booking.closed` before `staleRevision` `0126:215-218`; expiry cancels `0053:352`; fixed refusal `surface-composition.ts:3179-3214` | rows for `closed` (expired / otherwise), `unresolvedBoundary`, `groupOperationRequired` (§3.5); T6 named with C7; server never picks an offset (§3.4) |
| 8 replay; keep the skip | slot revision hashes choices `booking-slot.ts:166-167` (BOOKING-SLOT-1); skip `surface-contract.ts:728-742`; Generate needs `_detail` `billing-binding.ts:512-516` | skip kept permanently (§3.1); `taskIds` and `bookings` choices under `booking.slot/v2`; `addBookingSlotTasks` for existing roles; first-party owner behaviour; shared IDs fixed in this note only; BOOKING-SLOT.md still takes `usageQueryId` as a free choice and is owed the change (round 2 item 3) |
| 9 NOTE 11 settled | round 1 cited BOOKING-SLOT-1 `booking-slot.ts:62-66` as holding `availableInStates: z.null()`; that citation is stale: fix round `45d312516` removed it (`git grep availableInStates origin/packet/BOOKING-SLOT-1` finds only the orchestrator amendment text; revision still `'booking.slot/v1'` at `booking-slot.ts:163`) | the key is gone from the code; the note is written as if it never existed (§3.6) |
| 10 assistant gaps | `session.ts:1924-1940, 2398-2406`; `risk.ts:66`; `0126:94-99, 145-146` | Hold+Confirm refused except as the Book pair; card prints unit, offsets, zone name, pinned state; S5 over every wire key in a DST overlap; what the child snapshot protected (§3.8) |
| 11 controls, order, doors | compiler refuses non-read action `booking.ts:389-395`; step reads read-back only `surface-composition.ts:3191` | C1-C8, A10, A11 added; S4, S5, S1 strengthened (§4); "Held until" moved to slice 2 with T4; BOOKING-SLOT slice 2 dependency named (§5); §9 added |

### Round 2: the confirming read (VERDICT: AMEND AGAIN)

Each item was checked against the code before applying (`origin/main` `3ce189bc5`, `origin/packet/BOOKING-SLOT-1`).
The read's line numbers hold, with one correction noted under item 1. None was found wrong.

| Item | Verified at | Change in this note |
| --- | --- | --- |
| 1 state check missing from the set path | exact-set and kit roots return into `booking_apply_kit` at `0126:29`, before the receipt lookup `:101-105` and the owner-revision check `:110-112`; kit receipt lookup `:341-345`; per-member owner read `:383-385` (members may sit on different owner records); each member loaded from the catalog at `:274-276`. Correction: the read says `:383-385` is `FOR SHARE`; it is a plain `SELECT revision` today, as is `:109-111`, so `0134` adds `FOR SHARE` in both | the read's simpler option holds against the code (`op` at `:22-26` and `member_op` at `:274-276` come from the pinned catalog; the precondition shape and the owner column lookup have precedent in `editor.ts:191-203` and `0057:89-90`), so the check is in SQL in both functions and the executor passes nothing; the per-member check sits after the receipt return and each member's own revision check (§3.6.3); set forms of S7 and S2 added, S8 sharpened (§4); fallback stated if slice 3 finds the SQL read does not hold |
| 2 busy record loses its buttons | full mode refuses past 4,096 history rows whatever the window (`0062:202-203`) and past 512 bookings (`:221`); `booking.usageLimit` is mapped to "unavailable" with a permission sentence; `page_size` validated at `:182`, unused in full mode (`:200`); one live per (owner, role) index `0088:116-117` | migration `0133` also gives a live-only answer, and T3, Hold, Confirm, Cancel and the assistant take their booking id from it (§3.2.2-3, §3.8); "You cannot see this {Owner}'s bookings" is kept for a real permission refusal, and a usage-limit answer and any other read failure each get their own sentence (§3.2.4); control C9 (§4) |
| 3 shared ids "written into both notes" | only this note and the packet record changed; `BOOKING-SLOT.md` on `packet/BOOKING-SLOT-DESIGN:181` still takes `usageQueryId` as a free choice | §8 round-1 row 8 corrected; **owed there, not edited here**: BOOKING-SLOT §3.4/§7 default `usageQueryId` (and the permission id) to `<own>_bookings` (packet record, "Owed elsewhere") |
| 4 stale citation for `availableInStates` | fix round `45d312516` removed it from `booking-slot.ts` (revision still `'booking.slot/v1'` at `:163`; the skip is permanent in `surface-contract.ts`) | round-1 row 9 corrected; the finding is closed in code |
| 11 (read's wording item) `addBookingSlotTasks` rule unclear | §3.1 said both "refuses if the role already has Tasks" and "accepts a role that has every Task but Book" | one rule stated: accepts a role lacking at least one Task, adds exactly the missing ones, refuses a role that has them all (§3.1) |

Items 5-10 and 12-14 of the read are confirmations and need no change.

### Round 3: the orchestrator's ruling on live mode (option A, binding)

The first slice-1 lane stopped at step one: a live-only answer cannot be had from `booking_owner_usage` without
changing its contract (it requires a finite window, `0062:181`, and billing reads its v1 answer). The orchestrator
ruled option A: add the new function `platform.booking_owner_live`, selected by `usage: {live: true}`, answering
`booking.ownerLive/v1` (live bookings only, no cursor, no history fields, terms without `operation`), with the same
owner/permission check and terms function. `booking_owner_usage`, its v1 answer and every existing caller stay
unchanged; an empty or missing window refuses exactly as before; `<own>_bookings` keeps one definition. Written into
§3.2.2 and §9. Check-3 N2 is carried in: "ran out" is decided from the deadline pinned at review, and
`terms[].operation` is dropped from the live shape. Slice-1 controls added by the ruling: removing the owner/permission
check in `booking_owner_live` turns the live-shape test red; the windowed read and its refusals are pinned
byte-identical.

## 9. One-way doors

These survive a lineage reset once a tenant exists (AGENTS.md §3 STOP (a)); they are settled here so the build
does not stop on them:
- The four Task ids `ns:action.<own>_<role>_hold|book|confirm|cancel`.
- `ns:permission.<own>_bookings` and `ns:query.<own>_bookings`, shared with exact sets.
- Hash domains `booking.slot/v2`, `booking.slotTasks/v1` and `booking.states/v1`.
- The refusal code `booking.ownerStateNotAllowed`.
- The assistant's flat Hold form `{resourceId, start, end, startOffsetSeconds?, endOffsetSeconds?}`.
- The three reader floors of §2.1 (composition, bookings read, booking precondition).
- The live-only mode of the `booking.ownerUsage` read (§3.2.2) and its `booking.usageLimit` sentence.
- The SQL function name `platform.booking_owner_live(release, fence, query_id, record_id)`, the selecting query
  argument `usage: {live: true}`, and the answer version `booking.ownerLive/v1` (§3.2.2, §8 round 3).
- The role's revision never carries the state rule.
