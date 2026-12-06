# TIME-CLOCK · Clocking in and out on any record

Design only (cloud lane, 2026-12-06). No product code, no migrations. Base `origin/main` at the time of the branch
cut. Inputs: `X6-WORKERS.md` (W1-W5), the merged W1 and W2-W5 code, `RENTAL-CUSTOMIZE-GAPS.md` rows S12, S15 and
S32, billing's dated selection, ADR-0094 stored decimals, the Customize patch vocabulary, the `bindRatePlan` and
booking member precedents, and the record-page Task design in `BOOKING-SLOT-UI.md` (branch
`packet/BOOKING-SLOT-UI-DESIGN`, not on `main`).

**Amended 2026-12-06** per the Critical design read `docs/execution/reviews/TIME-CLOCK-design-read.md` (BUILD WITH
AMENDMENTS). Every item was checked against `origin/main` @ `79fdcdac3`; all 24 are applied. The table that says
where each one was verified and what changed is in [Design read amendments](#design-read-amendments). Option C
stands unchanged: a platform capability, append-only revisions, one SQL writer, server time, server identity.

**Owner rulings (binding, 2026-12-06).** Building blocks, not features. One generic Customize block, _time entries
on a record_, that any record type can use: repair orders, fabrication jobs, handyman calls, deliveries. Never a
repair-only screen. Clock in and Clock out are generic Tasks on the record page. Plain-language sentences. The AI
drafter can propose it. Each business declares its own rules as settings: which states allow clocking, whether one
person may be clocked into two jobs at once. Nothing is hard-coded. Server time only; people state times only in
an audited correction.

**Defaults the owner has implied (applied throughout).** Nothing invents hours: a forgotten clock-out is never
closed silently, by a timer or by a switch. Buttons and results always name the person the server resolved. Default
rules are declared settings written into the release, never a value in code.

## 1. The problem in plain words

A rental business also repairs its equipment. Its owner built a **Repair order** record type in Customize, with the
states Open → In progress → Waiting for parts → Done → Invoiced. The owner wants to know who worked on each repair,
from when to when, and for how many hours. Later the owner wants to see what that labour cost at each technician's
rate and put the hours on the customer's invoice.

**Tuesday, repair order RO-1042 (a mini excavator with a hydraulic leak).**

- 08:02. Ana signs in on her phone, opens RO-1042 and taps **Clock in as Ana Ruiz**. The page shows "Ana Ruiz
  clocked in at 08:02". At the top of every page she now sees "Clocked in · RO-1042 · since 08:02", with a Clock
  out button.
- 08:15. Ben signs in on the workshop tablet and clocks in on the same order. The button he taps says **Clock in as
  Ben Okafor**, so if the tablet were still signed in as Ana, he would see her name before he tapped. The order's
  **Time** list shows two open rows: Ana since 08:02 and Ben since 08:15.
- 12:00. Ana taps **Clock out** for lunch. Her row closes as 08:02-12:00, 3.97 h. At 12:31 she taps **Clock in**
  again, and a new row opens. A lunch break is two entries with a gap between them, so there is no separate break
  concept.
- 12:40. Ben tries to clock in on RO-1043 without clocking out of RO-1042. The business chose "one job at a time",
  so he sees: "Ben Okafor is clocked in to RO-1042 since 08:15. Clock out there first." If the business had chosen
  "switch", Clock in would first show "This also clocks Ben Okafor out of RO-1042 (since 08:15)", and one tap would
  close RO-1042 at 12:40 and open RO-1043 at 12:40.
- 17:05. Ana clocks out. Ben goes home and **forgets**. At 21:00 his row is still open and marked "Open too long".
  On Wednesday morning Ben cannot clock in anywhere: "Ben Okafor is still clocked in to RO-1042 since Tuesday
  08:15. Ask a lead to fix that entry, or set its end." Even under "switch", the forgotten entry is not closed by
  his next clock-in, because that would invent 24 hours. The workshop lead Carla opens the row and uses **Correct
  time**. She sets the end to 17:10 and gives the reason "Forgot to clock out; left with Ana". The list now shows
  08:15-17:10 with "Corrected" and "Stated time" marks. The original open row is still visible in its history, and
  nothing was deleted.
- Totals on RO-1042: Ana 3.97 h + 4.57 h, Ben 8.92 h; record total 17.45 h (summed in seconds, rounded once). Once
  approval and labour cost land (§9), Carla approves the entries. Each approved entry freezes the technician's rate
  for that work day and its cost.

The facts recorded are: **who** (the person and the worker record their sign-in was linked to at the start),
**which record**, **from** and **to** as server instants, **hours** as whole seconds, and the **work day** in the
company's calendar. Every correction is a new revision with an author and a reason.

## 2. What exists and is reused

### 2.1 On `main`

| Need                        | What exists (file:line on `origin/main`)                                                                                                                                                                                                                                                                       | Reuse                                                                                                                                                                         |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who is signed in, as worker | W1 link table `platform.staff_record_links`, append-only, `linked_at`/`unlinked_at` per row, two live unique indexes (`db/migrations/0123_staff_record_links.sql:3-26`). Locking resolver `platform.staff_linked_record()` (`0123:97-111`) resolves the **session principal only** (`0123:101`)                | Clock in and clock out of one's own entry use it. Entries for someone else need a new resolver (§4.2, `time_worker_of`)                                                       |
| Target eligibility          | `north_star_internal.staff_record_target` (`0123:30-50`); compiler `accountLinkTarget` (`packages/compiler/src/storage.ts:1556-1558, 1673`)                                                                                                                                                                    | Unchanged. The worker on a time entry is the linked Party                                                                                                                     |
| Owner links a sign-in       | Staff page, a static form in the identity process: "Record ID to link to this staff ID" (`apps/api/src/staff-identity-http.ts:206-209`). Ceremony-gated writer `platform.staff_change_record_link` (`0125:19-57`). Boot check keeps serving roles away from the identity role (`apps/api/src/staff-protocol.ts:48-57`) | Unchanged. A worker picker is its own item (§2.3), not a slice 1 bridge                                                                                                       |
| "Linked to" on the party    | `withAccountLinkState` (`packages/postgres-provider/src/account-link-read-model.ts:14-53`) over `platform.staff_record_link_state` (`0125:103-118`)                                                                                                                                                            | The owner checks that a technician is linked before go-live                                                                                                                   |
| Viewer-bound values         | `CONTEXT_OPERAND_IDS.currentUser` / `currentRecord` (`packages/canonical-model/src/surface-presentation-schema.ts:83-101`), resolved per viewer by W5                                                                                                                                                           | "My time" (§6.4) and the pattern for "my open clock": the server resolves the viewer                                                                                          |
| Server time, test clock     | `north_star_internal.booking_now()` (`0050_booking_commitments.sql:120-122`)                                                                                                                                                                                                                                   | `time_now()` has the same shape                                                                                                                                               |
| Company work day            | `business_calendar_at` returns **no row** when nothing is declared (`0073_business_calendar.sql:125-143`); `business_day_of` (`0073:147`); the refusing wrapper `business_day` ("there is no UTC default", `0073:159-165`)                                                                                     | The writer calls `business_calendar_at` once (it needs the version ID too) and refuses `timeClock.calendarUndeclared` on no row, the same rule `business_day` enforces        |
| Capability writer pattern   | `north_star_internal.booking_apply` (`0050:398`) behind a platform wrapper; READ COMMITTED, pinned fence, operation from the pinned catalog; current body a full `CREATE OR REPLACE` (`0126_booking_exact_sets.sql:2`). Receipts store and compare actor, operation, input and release (`0050:247-251`, `0050:460-464`) | `north_star_internal.time_apply` copies this skeleton, receipts included                                                                                                      |
| Trust rows                  | The executor returns change document, domain event, invocation and outbox IDs (`packages/postgres-provider/src/booking-capability-executor.ts:344-349`); the receipt FK points at the invocation (`0050:253-256`)                                                                                              | Every `time_apply` write emits the same four trust rows (§8)                                                                                                                  |
| Exact money                 | ADR-0094 stored decimals: quantize once by a declared mode                                                                                                                                                                                                                                                     | Cost = rate × seconds ÷ 3600, rounded once, half-even (§9)                                                                                                                    |
| Record-page Task            | `compositionAction`; value sources `literal`, `record`, `selected`, `input`, `step`, `generated` (`packages/canonical-model/src/schemas.ts:826-847`). At most 24 actions (`schemas.ts:1280`; `apply/shared.ts:66`). Child datasets, at most 12 (`schemas.ts:1279`, `:1082-1135`)                               | Clock in / Clock out Tasks; the Time list is a child dataset                                                                                                                  |
| Operation tier, confirmation | Tier `o0` (`packages/customization/src/apply/lifecycle.ts:196`); confirmation `none \| humanRequired` (`schemas.ts:2839`)                                                                                                                                                                                     | Clock operations: tier `o0`, confirmation `none`                                                                                                                              |
| Customize writes a Task     | `bindRatePlan`: `recordComposition`, duplicate-ID and action-limit refusals, IDs derived from the recorded operation ID (`packages/customization/src/apply/billing-binding.ts:507-553`; `apply/editor.ts:118`). Company-owned, Customize-built type only (`billing-binding.ts:211-220`)                          | `addTimeEntries` follows it exactly                                                                                                                                           |
| State precondition          | `statePrecondition` (`apply/editor.ts:191`)                                                                                                                                                                                                                                                                    | `limitTimeClockStates` (§5.3)                                                                                                                                                 |
| Drafter registry            | `DRAFTER_KINDS` plus dated `DRAFTER_EXCEPTIONS` (`packages/customization/src/ai-draft-kinds.ts:170-420`); `CUSTOMIZATION_PATCH_KINDS` (`patch.ts:645`)                                                                                                                                                         | Three new kinds                                                                                                                                                               |
| Popup block                 | Lists Tasks whose first step carries **both** system bindings and re-adds `expectedRevision` when it builds the Task (`packages/canonical-model/src/popup-actions.ts:108-114, 265-271, 451`)                                                                                                                    | Admitting a Task with no `expectedRevision` is a real change to the filter and the builder (§6.2), not one line                                                               |
| No hard delete              | AGENTS.md §5 Gates (`AGENTS.md:114`)                                                                                                                                                                                                                                                                           | Void is a revision                                                                                                                                                            |

### 2.2 Designed elsewhere, not built (dependencies, not reuse)

| Need                         | Where it is designed                                                                                                       | Consequence here                                                                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| State rule as its own member | `limitBookingStates`, BOOKING-SLOT-UI §3.6, slice 3 (zero matches on `main`)                                               | `limitTimeClockStates` copies its design, not its code; slice 4 depends on it                                                                          |
| Declared-read value source   | BOOKING-SLOT-UI T3; T6 `returnsToEntry` catalog marks (no `returnsToEntry` in any `.ts` on `main`)                         | T7 (§6.1) follows T3; slice 1 runs after BOOKING-SLOT-UI slice 1                                                                                        |
| Hidden button by offer rule  | BOOKING-SLOT-UI T5, slice 3                                                                                                | Only slice 4 (state limit) uses it. Correct time has its own offer rule (§6.2)                                                                          |
| Dated rate selection in SQL  | `headsAt` is a private TypeScript function over instants and a publication cut-off (`packages/domain/src/billing/terms.ts:67-88`) | Slice 5 writes a new SQL selection on a date that copies its rule (effective, then publication). Not a reuse. C17 tests the SQL                         |
| Labour lines on an invoice   | X5-DOCGEN (branches only)                                                                                                  | Slice 6 depends on it                                                                                                                                   |

### 2.3 Which X6 slices this needs first

- **W1 (merged) and W2 (merged) are enough for clocking oneself in.** `staff_linked_record()` returns the session
  principal's worker under lock.
- **Is W1's link reachable today? By the owner, yes. By Customize, no, and that is by design.** An owner gives a
  Party the Worker role (W2) and links a sign-in on the Staff page (`staff-identity-http.ts:208`). Customize cannot
  make a link: S15 refuses `declareStaffLink`, because the link is an owner-audited identity act. Technicians are
  Parties with the Worker role (S12).
- **A worker picker on the Staff link field is its own item, `STAFF-WORKER-PICKER`, not part of this vertical.** The
  Staff page is a static form in the identity process (`staff-identity-http.ts:206-209`). A composition `reference`
  input belongs to the app runtime, the eligibility reads are granted to runtime roles only (`0125:99`, `0125:118`),
  and the boot check keeps serving roles away from the identity role (`staff-protocol.ts:48-57`). A grep of
  `db/migrations` on `main` finds no module-data grant to `north_star_identity` (its grants are contact and staff
  tables). The picker crosses a security boundary and needs its own design read. Until it lands, the owner pastes
  the Party's Record ID, which works today.
- **W3 (fields at transition) is not needed.** Time entries are their own facts.
- **W4 (labour rate and frozen cost) is slice 5** (§9). Its X6 dependencies (W1, W2, X7, X12) stand.
- **W5 (merged) supplies the viewer binding.** A Customize-made "My time" view also needs S32 (audit build item
  6(b)), owed today.

## 3. Options compared

| Option                                                                                                                                                                       | For                                                                                                                                                                                                                                                                       | Against                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Customize-only composition:** a "Time" line table on the record with two `addDateTimeField`s, a worker link, and W3-stamped start/end                                   | No new storage. Uses today's members                                                                                                                                                                                                                                      | Lines are edited through the record, so two technicians clocking at once collide on the record revision. A line's times are editable inputs, which means client time and silent edits of hours. There is no way to say "one open clock per person" across records, no append-only history, and no "my open clock" across records                                                                                              |
| **B. Book the technician:** make the Party a bookable resource and treat clocking as the tracked fulfilment (Start/Return, `0059_booking_fulfilment.sql`) of a technician slot | Reuses booking's diary and its "one at a time" rule                                                                                                                                                                                                                       | A booking is a plan with holds and deadlines. Clocking records what actually happened, with no plan. A slot holds one live booking, so a lunch break needs a new booking. This mixes planned and actual time                                                                                                                                                                                                                  |
| **C. A platform capability `time.entry/v1` with its own append-only facts, written by one SQL writer, and declared on any record type by one Customize member** (recommended) | Server time and server identity. Concurrency is safe under one per-person lock. Corrections are revisions. Rules are declared settings, enforced in SQL so the assistant and the API obey them too. Generic for every record type. Follows the booking pattern. Feeds W4 and invoicing from stored facts | A new capability, migrations and a reader floor (Critical set). New composition value source (T7) and list extensions (T8)                                                                                                                                                                                                                                                                                                    |

**Recommendation: C.** It is the only option that keeps hours from being silently wrong: clients cannot set the
instants, a correction never overwrites, and the overlap rule is enforced in one locked place, for clock events and
for stated times alike. Option A remains right for _planned_ hours ("estimate: 4 h") as an ordinary field.

## 4. The stored shape of a time entry

One capability, `northstar.time:capability.entries`, binding version `time.entry/v1`. Platform schema, forced RLS
by tenant and environment, `REVOKE ALL FROM PUBLIC`, and no direct grants. Only the SECURITY DEFINER writer and the
read functions touch the tables (0123's pattern).

### 4.1 Tables

**`platform.time_entry_revisions`** is append-only. A trigger refuses UPDATE, DELETE and TRUNCATE, as
`booking_history_immutable` does at `0050:114-118`.

| Column                                             | Meaning                                                                                                                                                                                   |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tenant_id, environment_id`                        | Scope (RLS)                                                                                                                                                                               |
| `entry_id uuid, revision int`                      | Primary key `(tenant_id, environment_id, entry_id, revision)`. Revision 1 is the clock-in or the add                                                                                     |
| `block_id text NOT NULL`                           | The declaring `addTimeEntries` block (§5.1). Its record type comes from it                                                                                                               |
| `company_id uuid NOT NULL`                         | The record's owning company, read under lock at clock-in and frozen (door 11)                                                                                                            |
| `entity_id text, record_id uuid` (NOT NULL)        | The record worked on                                                                                                                                                                      |
| `principal_id uuid NOT NULL`                       | The person (staff account) the entry is for. Frozen. FK to `platform.staff_accounts`                                                                                                     |
| `worker_entity_id text, worker_record_id uuid`     | NOT NULL. The worker linked to `principal_id` **at `started_at`** (§4.2). Frozen, so a later relink keeps attribution. A corrected start re-resolves it at the new start (§4.2)          |
| `started_at timestamptz NOT NULL`                  | Whole second                                                                                                                                                                              |
| `ended_at timestamptz NULL`                        | NULL while open. `CHECK (ended_at IS NULL OR ended_at >= started_at)`                                                                                                                    |
| `seconds bigint NULL`                              | Whole seconds. NULL while open. `CHECK` that it equals the difference                                                                                                                    |
| `work_day date NOT NULL`                           | `business_day_of(zone, boundary, started_at)` from the calendar version in force at `started_at`                                                                                         |
| `calendar_id uuid NOT NULL, calendar_version int NOT NULL` | Which calendar version dated it                                                                                                                                                   |
| `state text NOT NULL`                              | `open`, `closed` or `void`. Slice 5 adds `approved`                                                                                                                                      |
| `cause text NOT NULL`                              | `clockIn`, `clockOut`, `switchOut`, `correct`, `add`, `void`. Slice 5 adds `approve`, `unapprove`, `reprice`                                                                             |
| `start_source text NOT NULL, end_source text NULL` | Two columns, each `clock` (server instant) or `stated` (a person stated it in a correction or an add)                                                                                    |
| `actor_principal_id uuid, recorded_at timestamptz` | Who wrote this revision and when (server time). For a clock event, the actor equals `principal_id`                                                                                        |
| `note text NULL`                                   | Clock out's optional note (1-200 characters)                                                                                                                                              |
| `reason text NULL`                                 | Required for `correct`, `add`, `void` and `unapprove` (1-200 characters)                                                                                                                 |
| `release_id uuid, request_key uuid`                | Pinned release and idempotency key                                                                                                                                                       |
| `invocation_id uuid NOT NULL`                      | The trust invocation of the write (FK, deferred, as the booking receipt does)                                                                                                            |

**`platform.time_entry_heads`** is the current revision per entry: `entry_id`, `revision`, `state`, `principal_id`,
`block_id`, `record_id`, `company_id`, `started_at`, `ended_at`. Only the writer maintains it, in the same
transaction, and it can be rebuilt from the revisions. Every read uses it, so a total never sums superseded
revisions (control C9). A partial unique index `(tenant_id, environment_id, principal_id, record_id) WHERE state =
'open'` makes "the same record twice" impossible in every mode. The overlap rule cannot be an index, because
`allow` exists.

**`platform.time_clock_people`** is one row per `(tenant, environment, principal)`, created on first use. The writer
locks it `FOR UPDATE` before it looks at the person's entries, for every action that can change that person's
intervals: clock in, clock out, switch, correct, add, void. This serializes one person's time across all records
and companies, as `booking_owner_cursors` does for owners (`0050:27-38`).

**`platform.time_receipts`** keys `(tenant, environment, request_key)` and stores `actor_id`, `operation_id`,
`input`, `release_id`, `receipt_id` and `result`, as `booking_receipts` does (`0050:247-256`, FK to the invocation at `0050:253-256`). A replay with the
same four values returns the first result and writes nothing. A replay with any of them different refuses
`timeClock.requestKeyConflict`, so a reused key never returns another person's result.

### 4.2 Which worker an entry carries

- **Clock in:** `staff_linked_record()` in the writer's transaction (`0123:97-111`). It resolves the session
  principal, which is the entry's person.
- **Add and correct (entries for someone else, or a moved start):** a new locking resolver
  `north_star_internal.time_worker_of(t, e, principal, at timestamptz)`. It reads the subject's link row live at the
  stated start (`linked_at <= at AND (unlinked_at IS NULL OR unlinked_at > at)`, from the append-only rows in `0123`)
  `FOR SHARE`, and checks eligibility with `staff_record_target`. No row refuses `worker.notLinkedAt`: "Ben Okafor's
  sign-in was not linked to a worker on Tuesday 8 Dec at 08:00." The actor's own link is never read for someone
  else's entry (control C19). It is internal; only `time_apply` calls it.

### 4.3 Rules

- **Append-only, corrections as revisions.** Nothing is updated or deleted. Void is a revision.
- **Server time, never client time, for clock events.** Clock in and clock out accept a closed list of input keys:
  clock in `{recordId}`; clock out `{recordId, entryId, entryRevision, note?}`. Any other key refuses
  `timeClock.inputRefused` (control C1). The writer reads `north_star_internal.time_now()` once, after the person's
  lock, and truncates it to the second.
- **Stated times.** Only `correct` and `add` take stated instants. They are marked `stated`, bounded (not in the
  future, end ≥ start), and checked against the same person's other non-void entries under the person's lock: when
  overlap is `refuse` or `switch`, an interval that overlaps another entry refuses `timeClock.overlapsOtherEntry`:
  "That would overlap Ben Okafor's time on RO-1043 from 12:31 to 17:00." (control C21).
- **Clock steps backwards.** The new instant is `greatest(now, the person's latest ended_at)` for a clock-in, and
  `greatest(now, started_at)` for a clock-out. A duration is never negative and a person's entries never interleave
  because the host clock stepped (control C11). This is a business fact recorded from instants, not timeout logic.
  The time source is injectable for tests.
- **Company calendar day.** `work_day` is dated by the start instant and never split at midnight (§7.3). No
  declared calendar refuses `timeClock.calendarUndeclared`: "Rental Co has no business calendar. An owner sets one
  in Settings before time can be recorded." (control C24). A correction that moves `started_at` recomputes
  `work_day`, `calendar_id` and `calendar_version` from the version in force at the new start, and re-resolves the
  worker (§4.2). Slice 5 rates hang on that day.
- **Hours.** Stored as whole `seconds`. Totals sum seconds first and round once to two decimals of an hour for
  display ("17.45 h"). Per-row figures are rounded separately and are never added up.

## 5. Customize patch kinds

All three are change-set members. Hash domains are versioned, as `booking.slot/v2` is. IDs are derived once at
draft and recorded in choices, so replay never re-derives them (Finding 8 precedent).

**Scope of the block in v1:** a company-owned (`entityOwned`) record type built in Customize, the same refusal
`bindRatePlan` uses (`billing-binding.ts:211-220`). Nothing in the stored shape, the members, T7 or the sentences is
repair-specific. Whether a first-party record type (for example a first-party delivery) may carry the block is owner
question Q10; the recommendation is "not in v1".

### 5.1 `addTimeEntries`: the block

```ts
export const TimeEntriesPatch = z.strictObject({
  kind: z.literal('addTimeEntries'),
  entityId: id, // the record type (repair order, job, call, delivery)
  blockId: id, // ns:time.<own>; permanent
  revision: id, // ns:revision.te_<sha256(['time.entries/v1', blockId, choices])>
  choices: z.strictObject({
    label: z.string().min(1).max(40), // "Time" (the list's heading)
    operationIds: z.strictObject({ clockIn: id, clockOut: id, correct: id.nullable() }), // correct: slice 2
    taskIds: z.strictObject({ clockIn: id, clockOut: id, correct: id.nullable() }), // always Tasks
    entries: z.strictObject({ queryId: id, readPermission: id }), // the Time list read
    permissions: z.strictObject({ clock: id, correct: id.nullable() }),
  }),
});
```

Apply mints the following:

- The capability requirement `northstar.time:capability.entries` v1, with effect `recordMutation` (the `require(...)`
  call `bindRatePlan` uses at `billing-binding.ts:553`).
- The operations `<own>_clock_in` and `<own>_clock_out`, effect `registeredCapabilityEffect`, tier `o0`,
  confirmation `none`, binding `{bindingVersion:'time.entry/v1', operation:'clockIn'|'clockOut', blockId}`.
- The read `<own>_time_entries` and its permission. Minted permissions only, under the `custom_` stem. Publishing
  grants nothing, and roles that hold every permission receive them (BOOKING-SLOT rule). **Slice 1 starts with a
  test that a minted `custom_` permission can be granted to a non-owner role**; if it fails, no technician can clock
  in and slice 1 stops (STOP (c)).
- The Clock in and Clock out Tasks and the Time child dataset on `<own>_detail` (§6).
- **If the release carries no `setTimeClockRules` member**, the same change set gains one with the recommended
  values (§5.2). The preview shows it as its own line, and the owner can change it before publishing.

It refuses with plain sentences:

- A first-party or not company-owned type: "Time entries need a company-owned record type you built."
- A second block on the same type: "Repair order already records time."
- Too many actions: "The Repair order page already shows 24 actions; time entries need 2 more."
- Too many child lists: "The Repair order page already shows 12 lists."

Preview sentences (slice 1 states only what slice 1 does):

- "Adds to the Repair order page: Clock in, Clock out and a Time list."
- "New permissions: Clock in on Repair orders; See Repair order time. Roles with every permission receive them; no
  other role does."
- "People clock in as the worker their sign-in is linked to. Link sign-ins on the Staff page."
- When the rules member is added with it: "Time rules for the whole business: one job at a time; entries open more
  than 12 hours are marked. A forgotten clock-out stays open until a lead fixes it."

### 5.2 `setTimeClockRules`: the business's rules (tenant-wide, always declared)

```ts
export const TimeClockRulesPatch = z.strictObject({
  kind: z.literal('setTimeClockRules'),
  revision: id, // ns:revision.tcr_<sha256(['time.rules/v1', choices])>
  choices: z.strictObject({
    overlap: z.enum(['refuse', 'switch', 'allow']), // one job at a time / move me / allow several
    flagOpenAfterHours: z.int().min(1).max(24), // "Open too long" mark, and the switch age limit (§7.2)
    selfCorrect: z.enum(['none', 'ownOpenEnd', 'ownUnapproved']), // what a person may correct on their own entries
  }),
});
```

- **Tenant-wide, because the person is tenant-wide.** A Party worker is shared across companies (X6 "Account and
  record"), so "may Ben be on two jobs at once" can have only one answer. Only one active rules member is allowed. A
  new one supersedes it and is replayed in order.
- **Always declared; nothing in code.** There is no reader default. The first `addTimeEntries` in a tenant brings an
  explicit rules member into the release (§5.1), with the recommended values `refuse`, `12`, `none` (slice 1) or
  `ownOpenEnd` (from slice 2). The compiler refuses a release that declares a time block and no rules member: "Time
  rules are missing. Add them in Customize." `time_apply` also refuses `timeClock.rulesUndeclared` if a pinned
  release reaches it without one, so a missing member can never fall back to a value in code (control C23). A later
  change of the recommended values changes only what new drafts propose, never a published release.
- **Where the rules live.** The rules member compiles into the pinned release's capability configuration for
  `northstar.time:capability.entries`: one tenant-level payload `time.rules/v1` beside the per-block operation
  bindings. `time_apply` reads it through a projection of the pinned release, as `booking_apply` reads its storage
  payload through `north_star_internal.booking_projection(t, e, r, kind)` (`0050:202`, `0050:427`). It is not an
  operation and is not read from the operation catalog.
- **Compiler admission grows by slice.** Slice 1 admits `overlap: 'refuse'` and `selfCorrect: 'none'`. Slice 2
  (corrections) admits `ownOpenEnd`. Slice 3 admits `switch` and `allow`. `ownUnapproved` is admitted only with
  slice 5 (approval), because before approval every entry is unapproved for ever (amendment 9). A refused value says
  so: "Moving people between jobs is not available yet."

### 5.3 `limitTimeClockStates`: when clocking in is allowed (per record type)

```ts
export const TimeClockStatesPatch = z.strictObject({
  kind: z.literal('limitTimeClockStates'),
  blockId: id,
  revision: id, // ns:revision.tcs_<sha256(['time.states/v1', blockId, choices])>
  choices: z
    .strictObject({
      stateField: id, // the type's lifecycle state field (offered)
      states: z.array(id).min(1).max(20),
      whenLeft: z.literal('keepOpen'), // v1; see owner question Q3
    })
    .nullable(), // null: clocking allowed in every state again
});
```

This follows the `limitBookingStates` design (BOOKING-SLOT-UI §3.6, not on `main`). Apply writes `precondition`
(any-of `statePrecondition`, `apply/editor.ts:191`) on `<own>_clock_in` only. **Clock out, correct and void are
never limited** (control C8b). `time_apply` checks the precondition in SQL from the pinned catalog, after the
receipt lookup, with the record row read `FOR SHARE` (control C8). The compiler refuses a listed state the
lifecycle no longer has: "The Repair order time rule lists Waiting for parts, which the Repair order lifecycle no
longer has. Change the rule first." Preview: "People can clock in on a Repair order only while it is In progress.
Clock out is always allowed."

### 5.4 How the owner adds the block in Customize

The record type's Customize screen gets one entry under "Add to this record type": **Time entries**. It opens a
form with one field, the list's heading ("Time"), and shows the preview sentences of §5.1. Saving drafts the
`addTimeEntries` member (and the rules member when none exists) through the same draft path `bindRatePlan` uses.
The tenant-wide rules have their own entry under Settings → **Time rules**, a form over the three choices of §5.2
with one plain sentence per option. This is how slice 1 offers the block while the drafter is still excepted.

### 5.5 Drafter

Slice 1 adds `addTimeEntries` and `setTimeClockRules` to `DRAFTER_EXCEPTIONS`, dated and owned by slice 3, as
`bindRatePlan` does at `ai-draft-kinds.ts:414-420`. Slice 3 adds choice drafts (rule 10: the model picks only
offered IDs):

- `addTimeEntries: {entityId, label?}`. Guidance: "Let people clock in and out on a record type you built, recording
  who worked, from when to when, and hours. Use for repair orders, jobs, service calls, deliveries: any work done on
  a record. One per record type."
- `setTimeClockRules: {overlap, flagOpenAfterHours, selfCorrect}`. Guidance: "How clocking works for the whole
  business: may one person be clocked into two records at once (refuse, switch, allow), after how many hours an
  open entry is marked, and what people may correct on their own entries."
- `limitTimeClockStates` (slice 4): `{action:'limit', blockId, states:[labels]} | {action:'open', blockId}`.
  Guidance: "Say in which states people may clock in. Clock out is always allowed."

Eval cases: TC01 "Technicians clock in and out on repair orders." → `addTimeEntries`. TC02 "A tech can only be on
one job at a time; moving to another job should clock them off the first." → `setTimeClockRules{overlap:'switch'}`.
TC03 "Only allow clocking while the repair is In progress." → `limitTimeClockStates`. TC04 "Track hours on
fabrication jobs and deliveries too." → two `addTimeEntries`. TC05 "Only let techs see their own hours." → the W5
disclosure, not a restriction: "Filtered to you. Others with access can see these records."

## 6. Record page, Tasks and indicator

### 6.1 T7, the time-clock value source

`compositionValue` gains `{source:'timeClock', blockId, field}` with these fields, resolved on the server for the
viewer from one read per record page (`time_my_open_entries()`, §6.4):

- `myName`: the display name of the person the server resolved for this request (the session principal's staff
  name). Used in Task labels and results.
- `myOpenEntryId`, `myOpenRevision`, `myOpenSince`: the viewer's open entry **on this record**, or `null`.
- `myOpenElsewhere`: the record title of the viewer's open entry on another record (or "a Repair order in Company
  B" when the viewer can no longer read it, §6.4), or `null`.
- `myOpenElsewhereStale`: `true` when that entry is past `flagOpenAfterHours`.

If the read is unavailable, every T7 value is unavailable (throws), so no Clock Task is offered. The page then says
"Time could not be read. Try again." A client never supplies these values. Optional v6 key under a raised
composition floor (ADR-0047 §7 pattern). It is generic: any Task can read "is the viewer clocked in here".

**Labels that name the person.** T7 adds one more composition key: a Task label may interpolate `{timeClock.myName}`
("Clock in as {name}"). The result sentence of both operations names the person from the writer's result, never
from the client: "Ana Ruiz clocked in at 08:02 on RO-1042." "Ana Ruiz clocked out at 12:00 (3.97 h)."

**Serialization:** T7 edits the same composition schema and floor that BOOKING-SLOT-UI slice 1 raises (T1, T3, T6).
Slice 1 here runs **after** BOOKING-SLOT-UI slice 1 is on `main`. Running both at once is a STOP (b) collision.

### 6.2 The Tasks

| Task                                                    | Inputs                                                         | Step bindings                                                                                                                             | Offered when                                                                   |
| ------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **Clock in as {name}**                                  | none                                                           | `recordId` ← record                                                                                                                       | `myOpenEntryId` equals `null`                                                  |
| **Clock out as {name}**                                 | Note (text, optional, ≤ 200)                                   | `recordId` ← record; `arguments.entryId` ← T7 `myOpenEntryId`; `arguments.entryRevision` ← T7 `myOpenRevision`; `arguments.note` ← input | `myOpenEntryId` notEquals `null`                                               |
| **Correct time** (slice 2, a row Task on the Time list) | Start, End (date-time, prefilled from the row), Reason (required) | `arguments.entryId` / `entryRevision` ← selected row; `arguments.startedAt`, `endedAt`, `reason` ← inputs                               | the selected row's `canCorrect` column is `true`                               |
| **Add time** (slice 2, list Task)                       | Person (reference over linked staff), Start, End, Reason       | `recordId` ← record; inputs                                                                                                               | the viewer holds the `correct` permission (read column `viewerMayCorrect`)    |
| **Void** (slice 2, row Task)                            | Reason (required)                                              | `arguments.entryId` / `entryRevision` ← selected row                                                                                     | the selected row's `canCorrect` is `true` and the row is not void              |

- **No `expectedRevision` on the record.** Clocking changes no record field. The stale check is the entry's own
  revision. The gateway parser accepts an absent `expectedRevision` (`semantic-operation-gateway.ts:3177-3179`),
  but moves require the key (`:2571-2575`) and the composition validator and the registered capability input
  contract were not checked. **Slice 1 starts with a test that a capability step with no `expectedRevision` is
  admitted end to end**, before any other work.
- **Clock in is one tap** (tier `o0`, confirmation `none`, no input), and the button names the person before the
  tap. **Under `switch` with `myOpenElsewhere` set, Clock in has a review step**: "This also clocks Ben Okafor out of
  RO-1042 (since 08:15)." Mechanism: a second Clock in Task variant with the complementary condition
  (`myOpenElsewhere` notEquals `null`) and a required read-only confirmation line, written by the rules slice when
  `switch` is declared. Clock out has a review step only when the note is filled.
- **Correct time's offer rule is its own**, not BOOKING-SLOT-UI T5. The Time list read returns a `canCorrect`
  column computed on the server for the viewer: the viewer holds the minted `correct` permission in the row's
  company, or the row is the viewer's own and `selfCorrect` allows it (`ownOpenEnd`: open rows only, end only).
  The prefill extends `defaultFrom` (today reference inputs only, `schemas.ts:945-960`) to date-time inputs with
  `{source:'selected', field}`; that is named composition work in slice 2.
- **Popup relabelling (slice 3).** The popup filter requires both system bindings and the builder re-adds
  `expectedRevision` (`popup-actions.ts:108-114, 265-271, 451`). Admitting a Task without `expectedRevision` changes
  the filter, the builder and their tests. It is a slice 3 item with its own test, not one line.
- With overlap `refuse` and `myOpenElsewhere` set, Clock in is still offered. A tap answers
  `timeClock.alreadyClockedIn` with its sentence and a link, which is clearer than a hidden button.

### 6.3 The Time list on the record page

A child dataset of `<own>_detail` over `<own>_time_entries(recordId)`. Columns:

- **Who**: the worker's name, and the sign-in name when it differs.
- **Day**: `work_day`.
- **From** and **To**: in the company zone, with "+1 day" when To falls on a later calendar day.
- **Hours**.
- **Status**: Open · Closed · Corrected · Void · (later) Approved · Invoiced.
- **Marks**: "Open too long" past `flagOpenAfterHours`; "Stated time" when either bound is `stated`; "Clocked in
  while Done" (§7.5). All computed by the read as text, so slice 1 needs no list extension for them.
- Open rows show "Open since 08:02". No running timer in v1: it would need a client clock in the list.

**T8, list extensions the slices need (named composition work, slice 2):** a total footer computed by the read from
summed seconds ("Total 17.45 h · open entries are not in the total"); a per-row history popover over the entry's
revisions with actor, time and reason; a "Show void" toggle (void rows hidden by default). `compositionDataset` has
none of these today (`schemas.ts:1082-1135`). Until slice 2, the list has no void rows and no corrections, so the
gap is honest.

Reads run under the record's own company and read grant plus the minted read permission. A viewer without the
permission sees no list and no Clock Tasks.

### 6.4 "My open clock" indicator and "My time"

- **Indicator (app shell, slice 1).** One read per page load, `platform.time_my_open_entries()`. It resolves the
  principal from the trusted request context, like W5, and takes no client argument. It shows "Clocked in · RO-1042
  · since 08:02" **with a Clock out button**. If there are several (`allow`): "Clocked in to 2 records", each with
  Clock out. Past the flag: "Clocked in for 12 h 45 min. Forgot to clock out?" It never shows another person's entry
  (control C14).
- **Clock out from the indicator** calls the same clock-out operation of the entry's own block. It is authorised by
  `principal_id` alone (§8), so a person who lost the record's permission or company membership can still stop
  their clock. The record title is shown only when the viewer can still read the record; otherwise "a Repair order
  in Company B" (control C20).
- **"My time" list.** A list over the entries read, filtered with the W5 viewer operand. The Customize way to save it
  is S32 and is not repeated here.

## 7. Edge cases

1. **Forgotten clock-out. Nothing invents hours.** No timer, no switch and no clock-in closes an open entry that is
   past `flagOpenAfterHours`. The entry stays open, is marked, and the indicator nags. **Who may fix it:**
   - The person may tap Clock out now; the entry is then closed at now and keeps its "Open too long" history mark
     (the head records that it closed past the flag), so a long day is visible, not silent.
   - With `selfCorrect: ownOpenEnd` (slice 2), the person may set the end of their own open entry to a stated
     earlier instant, with a reason.
   - Anyone holding the minted `correct` permission (slice 2; owners and leads by role) may correct, add or void
     entries in companies they can access.
   - Every correction is a revision with `stated` source, actor and reason. A stated bound is never costed or
     invoiced until approved (§9).
2. **Clocking into two records.** Governed by `overlap`.
   - `refuse`: `timeClock.alreadyClockedIn`, "{name} is clocked in to {record} since {time}. Clock out there first."
   - `switch`: under the person's lock, **every** open entry of the person is closed with cause `switchOut` at
     instant T, and the new one opens at T. There is no gap and no overlap (control C12). **Exception: if any open
     entry is past `flagOpenAfterHours`, nothing is closed and the clock-in refuses `timeClock.staleOpenEntry`:
     "{name} is still clocked in to {record} since {day} {time}. Fix that entry first."** (control C22, owner
     question Q7). The result names every entry closed. An entry in a company the person can no longer access is
     closed like any other (the person's own clock), and the result names it as "a Repair order in Company B".
   - `allow`: all stay open. The indicator says so.
   - In every mode, clocking into the **same** record twice refuses `timeClock.alreadyHere`: "{name} is already
     clocked in here since {time}." The partial unique index (§4.1) enforces it.
3. **Across midnight or the company-day boundary.** One entry, dated by `work_day` of its start in the company
   calendar, honouring `business_day_boundary` (`0073:147`). A 22:00-02:00 shift is one entry on the start day. If
   the day starts at 04:00, a 02:00-06:00 entry is dated the previous business day. A calendar version change
   mid-entry does not re-date it. A corrected start re-dates it (§4.3). DST: seconds come from instants, so a
   fall-back night counts one hour more. Splitting is out of v1 (Q4).
4. **Unlinked person.** Clock in refuses `worker.notLinked`: "{name}'s sign-in is not linked to a worker. Ask an
   owner to link it on the Staff page." No row is written. Clock out of one's own open entry checks `principal_id`,
   not the link, so an unlink never traps an open clock. A deactivated account cannot sign in, so a lead closes the
   entry by correction. **Only people with a sign-in linked to a Worker Party can have time.** A subcontractor
   without a sign-in cannot, even through Add time (door 10).
5. **Record moved to a state that forbids clocking while someone is in.** v1 `whenLeft: keepOpen`: the entry stays
   open, the list marks it "Clocked in while Done", and Clock out works (Q3).
6. **Archived record.** Business data has no hard delete (`AGENTS.md:114`). An archived record refuses **Clock in
   only** with `timeClock.recordArchived`: "This Repair order is archived. Time cannot be added." Clock out,
   correction and void still work, and entries stay readable. The record row is read `FOR SHARE` at clock-in.
7. **Two companies.** `company_id` is the record's, frozen at clock-in (door 11). Reads require the viewer's access
   to that company (`0118`), so company A's lead never sees company B's entries (control C4). The overlap rule spans
   companies because the person is one. W4 rates are per company.
8. **Replay, double tap and a moved entry.** The same request key with the same actor, operation, input and release
   returns the stored receipt (control C10). A Clock out whose `entryRevision` is stale answers by what happened:
   if the head is closed, `timeClock.alreadyClockedOut` ("{name} already clocked out at {time}."); if the head is
   still open at a later revision (a lead corrected it), `timeClock.entryChanged` ("This entry was changed by {actor}
   at {time}. Check it and try again."). The Task then re-reads.
9. **Block or permission retired, release changes.** Retirement of a block is out of v1. A later member would retire
   Clock in and keep Clock out and correction active. Entries keep `block_id` and `release_id`.
10. **Assistant, API and workflows.** They use the same operations and SQL checks. `time_apply` refuses any actor
    whose execution principal is not `HUMAN` (`timeClock.humanOnly`: "Only a person can clock in or out."). The
    workflow channel runs as an `AUTOMATION` principal (`workflow-gateway.ts:212-216`); `approvingHumanId` is never
    used as the entry's person. The serving gateway issues `HUMAN` actors (`serving-gateways.ts:898-899`). Which
    actor the assistant channel issues is not checked (§15); whatever it is, the entry's person is the execution
    principal, and "Clock Ben in" by someone else is not an operation in v1 (Q5).

Refusal codes registered in `message-catalog.ts`, each with one sentence that names the person or the record:
`worker.notLinked`, `worker.notLinkedAt`, `timeClock.inputRefused`, `timeClock.requestKeyConflict`,
`timeClock.humanOnly`, `timeClock.rulesUndeclared`, `timeClock.calendarUndeclared`, `timeClock.alreadyClockedIn`,
`timeClock.alreadyHere`, `timeClock.staleOpenEntry`, `timeClock.alreadyClockedOut`, `timeClock.entryChanged`,
`timeClock.notThisRecord`, `timeClock.recordArchived`, `timeClock.stateNotAllowed`, `timeClock.statedTimeInvalid`,
`timeClock.overlapsOtherEntry`, `timeClock.notYourEntry`, `timeClock.correctionReasonRequired`,
`timeClock.invoiced`. Where an input fixes the refusal, it is marked to return to the entry step once T6 is on
`main`.

## 8. The writer, `time_apply`

`north_star_internal.time_apply(r, expected_fence, action, key, input, actor)` is SECURITY DEFINER, READ COMMITTED,
`SET timezone='UTC'`, behind a platform wrapper granted to `north_star_runtime`, as `booking_apply` is (`0050:398`).
Its order follows `booking_apply`:

1. Check the principal against the actor and the request ID. Refuse a non-`HUMAN` execution principal
   (`timeClock.humanOnly`).
2. Hold the release pointer `FOR SHARE` at the fence.
3. Read the operation from the pinned catalog. It must carry `time.entry/v1`. Read the rules payload from the
   pinned release (§5.2); none refuses `timeClock.rulesUndeclared`.
4. Check the input against the action's closed key list (`timeClock.inputRefused`).
5. Look up the receipt. Same actor, operation, input and release: return it. Different: `requestKeyConflict`.
6. Read the record row `FOR SHARE`. Check that it exists and is in the operation's company; read the company.
   **Clock in only:** refuse an archived record.
7. Clock in only: evaluate the state precondition from the catalog.
8. Resolve the worker: clock in `staff_linked_record()`; add and a moved start `time_worker_of(...)` (§4.2).
9. Lock `time_clock_people` `FOR UPDATE` (insert-then-lock on first use).
10. Read the person's heads and apply the action's checks:
    - **Clock in:** `overlap` (§7.2), including the stale-entry refusal under `switch`.
    - **Clock out:** `head.principal_id = principal`, `head.record_id = recordId`, `head.block_id =
      binding.blockId`, `head.state = 'open'`, `head.revision = entryRevision`. A mismatch of record or block refuses
      `timeClock.notThisRecord` (control C18), as `booking_apply` re-derives its target from the fact and checks it
      against the released binding (`0050:429-435`). **No permission and no record read grant is required for one's
      own entry** (§6.4).
    - **Correct, add, void (slice 2):** the minted `correct` permission in the entry's company, or `selfCorrect` for
      the person's own entry; the stated-time bounds and the overlap check against the person's other non-void
      entries (§4.3); `timeClock.invoiced` while a live invoice line cites the entry (slice 6).
11. `now := date_trunc('second', time_now())`, then `greatest(...)` per §4.3.
12. `business_calendar_at(t, e, company, start)`; no row refuses `calendarUndeclared`. `work_day :=
    business_day_of(zone, boundary, start)`.
13. Insert the revision(s), upsert the head(s), emit the trust rows (change document, domain event, invocation,
    outbox), write the receipt.

## 9. Approval and labour cost (slice 5 = X6 W4), and invoicing (slice 6)

- **Labour rate** (W4, unchanged from X6 "Dated cost"): a company-owned, append-only, dated rate per worker record,
  selected in SQL on the entry's `work_day`: the latest effective start on or before it, then the latest
  publication for a same-date correction. This copies `headsAt`'s rule (`terms.ts:67-88`) into a new SQL selection;
  it is not a reuse (control C17 tests the SQL). Functional currency.
- **Approve time**: a Task on the Time list (row or "Approve all closed"), held by a minted `approve` permission,
  optionally through the X30 approval block. It writes an `approve` revision that freezes the rate row ID, value
  and currency, `seconds`, and cost = rate × seconds ÷ 3600, quantized once, half-even, to the currency exponent
  (ADR-0094). **An entry with a `stated` bound is never costed or invoiced until approved, and the approver is not
  the person who stated that bound** (Q11).
- **Rounding** ("to the next 15 minutes") is a declared W4 setting, applied once per person, per record, per work
  day, to summed seconds, never per entry, so many short entries under `switch` do not each round up (door 3).
  Slice 5 designs how approval freezes it for that group.
- A missing rate refuses `rate.missing`: "Ben Okafor has no labour rate in Rental Co on 8 Dec 2026." A later
  backdated rate leaves approved cost intact. **Reprice** is an explicit visible revision. Correcting an approved
  entry first needs **Unapprove** (permission and reason), which writes a revision.
- **Invoicing (slice 6).** Approved entries are a source of labour lines through X5-DOCGEN: "create invoice from
  repair order" adds a line per worker (or per entry, a declared choice). The price comes from billing
  (`bindRatePlan`), never from the cost rate.
  - **One source row per entry.** A table `platform.time_invoice_sources(entry_id, invoice_line_id, ...)` with a
    unique index on `entry_id` among live rows, so two lines can never cite the same entry (control C25).
  - **Quantity from summed seconds.** A line's quantity is the sum of its entries' billable seconds ÷ 3600, rounded
    once, half-even, at a declared quantity scale (recommended 2 decimals of an hour). Never the sum of rounded
    per-entry hours.
  - **An invoiced entry is locked.** Unapprove, correct and void refuse `timeClock.invoiced` ("This entry is on
    invoice INV-2031. Credit that line first.") while a live invoice line cites it. A credit note that fully
    credits the line ends that source row, which releases the entry; a partial credit does not (Q9).
  - Labour cost to the ledger (X21) is a further optional slice and is not designed here.

## 10. Migrations (provisional numbers; one per slice; the orchestrator assigns at integration)

`main` ends at `0127`. BOOKING-SLOT-UI holds provisional `0133`/`0134`. Each number is a placeholder, renumbered by
`scripts/renumber-migrations.mjs`. Each slice that changes `time_apply` replaces its whole body (house pattern:
`0126_booking_exact_sets.sql:2`), so **each slice is rebased on the previous one and they run in order**; two
slices replacing the body in parallel would silently drop a branch.

| Provisional                 | Slice | Content                                                                                                                                                                                                                                                                                                            |
| --------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `0135_time_entries.sql`     | 1     | Four tables, RLS, append-only triggers, partial unique index on open heads, `time_now()`, `time_apply` for clockIn and clockOut with the `refuse` rule read from the pinned rules payload, reads `time_entries_for_record`, `time_my_open_entries`. Execute to `north_star_runtime` only. Boot check addition: serving and workflow roles have no INSERT, UPDATE or DELETE on the tables (`staff-protocol.ts:51-62` pattern) |
| `0136_time_corrections.sql` | 2     | `correct`, `add`, `void`; `time_worker_of`; stated-time bounds and overlap; `selfCorrect` `ownOpenEnd`; `canCorrect` read column                                                                                                                                                                                    |
| `0137_time_clock_rules.sql` | 3     | `switch` (with the stale-entry refusal) and `allow`                                                                                                                                                                                                                                                                |
| `0138_time_clock_states.sql` | 4    | The clock-in state precondition from the pinned catalog                                                                                                                                                                                                                                                            |
| `0139_labour_rates.sql`     | 5     | Labour rate publications; `approve`, `unapprove`, `reprice`; frozen cost; `ownUnapproved`                                                                                                                                                                                                                         |
| `0140_time_invoicing.sql`   | 6     | `time_invoice_sources`; the invoiced lock                                                                                                                                                                                                                                                                          |

Reader floors: a **capability floor** for `time.entry/v1` (an older executor must refuse a declaring release, per
ADR-0074), and the **composition floor** for T7 and T8. Each key is optional and additive. Pre-tenant (ADR-0066), a
refused storage change re-baselines.

## 11. One-way doors for the owner

Rulings on time, money or identity that survive a lineage reset (STOP (a)). Each has a recommendation; the owner
accepts recommended answers, so the design proceeds on them.

1. **Clock events use server time only. People state times only in an audited correction or add.** Recommend yes.
2. **An entry is never split. Its work day is the company business day of its start**, honouring the day boundary;
   a corrected start re-dates it. Recommend yes.
3. **Raw duration is whole seconds. Rounding happens once, by a declared rule, per person per record per work day on
   summed seconds; cost is rounded half-even once.** Recommend yes.
4. **Corrections are revisions, never edits or deletes. Void instead of delete.** Recommend yes.
5. **Nothing closes an open clock automatically, and `switch` never closes an entry past the open-too-long limit.**
   Recommend yes.
6. **The overlap rule is tenant-wide, because the worker is tenant-wide.** Rates are per company. Recommend yes.
7. **The capability ID `northstar.time:capability.entries`, binding `time.entry/v1`, one block per record type, and
   its `blockId`, are permanent.** Recommend accepting.
8. **The person on an entry is the execution principal at clock-in, plus the worker linked to them at the entry's
   start; for an added entry, the stated person and the worker linked to them at the stated start.** Frozen.
   Recommend yes.
9. **Time rules are always a declared release member; there is no default in code.** The first time block brings
   one with the recommended values, shown in the preview. Recommend yes.
10. **Time exists only for people with a sign-in linked to a Worker Party. No shared-device mode and no worker
    without a sign-in in v1.** Recommend yes (Q8).
11. **The entry's company is the record's company, frozen at clock-in.** Recommend yes.
12. **Open entries are excluded from totals, cost and invoices.** Recommend yes.
13. **An invoiced entry is locked until its invoice line is fully credited.** Recommend yes (Q9).

## 12. Owner questions (each has a recommendation; nothing waits)

- **Q1** Recommended values for a new tenant's rules: `refuse`, flag `12`, `ownOpenEnd` (`none` until slice 2).
  Recommend these.
- **Q2** Default `selfCorrect`: `ownOpenEnd`. It fixes a forgotten clock-out without a lead and cannot touch the
  start. Recommend it.
- **Q3** Record leaves an allowed state while someone is clocked in: v1 `keepOpen` (recommended). Later options:
  `refuseMove` or `clockOut` (closes at the transition instant, cause `stateLeft`).
- **Q4** Split entries at the company day boundary? Recommend no (door 2).
- **Q5** May a lead clock someone else in or out live (not by correction)? Recommend no in v1. A lead uses Add time
  with a reason.
- **Q6** Should a clock in also require a booking of that person on the record? Recommend no. Possible later as a
  declared condition using T3 + T7.
- **Q7** What does `switch` do with an old open entry? Recommend: refuse the clock-in with a sentence naming the
  entry when any open entry is past `flagOpenAfterHours`; close only entries inside the limit. Rejected
  alternative: close it and mark it, because that still puts invented hours in the total until someone notices.
- **Q8** A shared-device mode (one tablet, people pick themselves or badge in)? Recommend: not in v1. Each person
  signs in as themselves; every button and result names the person the server resolved, so a wrong sign-in is seen
  before the tap. A shared-device mode is an identity design of its own (a door).
- **Q9** Invoiced entries: recommend locked (door 13); a full credit of the line releases the entry; a partial
  credit does not.
- **Q10** May a first-party record type carry the block? Recommend not in v1: company-owned, Customize-built types
  only, as `bindRatePlan`. A first-party type later needs its own Task-placement design.
- **Q11** May a person approve an entry whose bound they stated themselves? Recommend no.

## 13. Test plan

**Silent-harm controls** (`test/evidence/TIME-CLOCK-S<n>.expected-red.json`). Each names a mutation and the
assertion that turns red for the right reason. Concurrency controls use two database connections held at a known
point, not two awaits.

| #   | Claim                                                       | Mutation → red                                                                                                                                                                         | Slice |
| --- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| C1  | Clock instants are server instants                          | Remove the closed key list → a clock-in with `startedAt: 07:00` is accepted (assert the `inputRefused` code). Second assertion: the stored instant equals the injected clock          | 1     |
| C2  | One open clock per person under `refuse`, even concurrently | Drop `time_clock_people FOR UPDATE` → with the person's row already present, two connections paused after the open-entry read both commit and two entries are open                   | 1     |
| C3  | Only the entry's person clocks it out                       | Remove the `principal_id` check → Ben closes Ana's entry                                                                                                                              | 1     |
| C4  | Company boundary on reads                                   | Remove the company filter in `time_entries_for_record` → company A lead sees company B rows                                                                                           | 1     |
| C5  | Revisions are append-only                                   | Drop the trigger → as the table owner, UPDATE of `ended_at` succeeds                                                                                                                  | 1     |
| C6  | Work day uses the company zone and boundary                 | Use the UTC date → an Auckland 08:00 entry is dated the previous day; in a zone west of UTC with a 04:00 boundary, a 02:00 local entry (UTC date differs from the business day) is misdated | 1     |
| C7  | An unlinked human writes nothing                            | Skip the link resolve → row written with a NULL worker                                                                                                                                | 1     |
| C9  | Totals read heads only                                      | Slice 1: the list read reads revisions → the row count doubles for a closed entry. Slice 2: sum revisions → a corrected entry counted twice                                         | 1, 2  |
| C10 | Replay returns the first result                             | Remove the receipt lookup → the replay does not return the first result and entry ID (assert both)                                                                                    | 1     |
| C11 | Duration never negative; entries never interleave           | Remove `greatest` with an injected clock stepping back 2 s → negative seconds, or a clock-in before the person's previous end                                                        | 1     |
| C13 | Archived record refuses clock in; clock out still works     | Drop the archived predicate → clock in on an archived record succeeds. Apply it to clock out → Ana cannot clock out of an archived order                                             | 1     |
| C14 | The indicator shows only the viewer's own entries           | Resolve by a client principal → Ben sees Ana's clock                                                                                                                                  | 1     |
| C18 | Clock out closes only an entry of this record and block     | Drop the `record_id`/`block_id` checks → block A's clock-out closes block B's entry                                                                                                   | 1     |
| C20 | A person can always clock out of their own entry            | Require the record read permission on clock out → Ben, removed from company B, cannot clock out from the indicator                                                                   | 1     |
| C23 | No rules member, no clock                                   | Fall back to a coded default → a release without rules clocks in                                                                                                                      | 1     |
| C24 | Undeclared calendar refuses                                 | Treat no calendar row as UTC → an entry is written with a UTC work day                                                                                                                | 1     |
| C26 | The entry's company is the record's company                 | Take the company from the actor's membership → an entry on a company B record carries company A                                                                                       | 1     |
| C27 | The worker stays frozen after a relink                      | Read the link on display → after Ben is relinked to another Party, his old entry shows the new worker                                                                               | 1     |
| C19 | An added entry carries the subject's worker                 | Call `staff_linked_record()` for Add → Carla's worker on Ben's entry                                                                                                                  | 2     |
| C21 | Stated times never overlap under `refuse`/`switch`          | Skip the overlap check on correct/add → Ben has 17 h in a 9 h day                                                                                                                    | 2     |
| C15 | Correction keeps the original and needs permission          | Overwrite the head without a revision, or skip the permission → history lost or a worker edits another's hours                                                                       | 2     |
| C12 | `switch` closes all and opens at one instant                | Read `time_now()` twice, with a test clock that advances on every call → a gap between the two entries                                                                               | 3     |
| C22 | `switch` never closes an over-age entry                     | Drop the stale check → Tuesday's open entry closes at Wednesday 08:00 as a 23 h 45 min closed entry                                                                                  | 3     |
| C8  | State limit enforced in SQL                                 | Skip the precondition check → the API clocks in on a Done order                                                                                                                       | 4     |
| C8b | Clock out never limited                                     | Write the precondition on clock out → a person is trapped in Done                                                                                                                     | 4     |
| C16 | Approved cost frozen                                        | Recompute cost on read → a backdated rate changes approved cost                                                                                                                       | 5     |
| C17 | SQL rate selection at the company-day boundary              | Use `started_at::date` or the first publication → wrong rate                                                                                                                          | 5     |
| C28 | A stated bound is not costed before approval by another     | Allow the stater to approve → Ben approves his own stated end                                                                                                                        | 5     |
| C25 | An entry is invoiced at most once, and locked when invoiced | Drop the unique source index, or the invoiced check on correct → two lines cite one entry, or an invoiced entry changes to 6 h                                                       | 6     |

**Ordinary tests:** the slice 1 pinning tests first (a minted `custom_` permission grantable to a non-owner role; a
capability step with no `expectedRevision` admitted end to end); the parse, apply and compile round trip for each
member, with golden output and replay byte-equality; preview and refusal sentences, each naming the person; the
compiler refusing a time block with no rules member; drafter coverage and TC01-TC05; Task offer and hide by T7
state; an unreadable T7 offers no Task; totals from summed seconds (the §1 example is 17.45 h, not 17.46 h); DST
fall-back duration; `rental-customize-discovery.test.ts` gains "Repair order records time", flipping to accepted in
slice 1.

## 14. Slices (smallest first, in order)

| Slice                | Deliverable                                                                                                                                                                                                                                                                           | Depends on                                                | Test it yourself (≤ 10 min)                                                                                                                                                                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Critical           | Pinning tests first. `0135`; `time_apply` clock in/out; `addTimeEntries` with its Customize entry and the rules member (`refuse`, flag, `none`); Settings → Time rules; T7 with named labels; open-too-long mark; indicator with Clock out; refusal sentences; drafter exceptions; C1-C7, C9-C11, C13, C14, C18, C20, C23, C24, C26, C27 | BOOKING-SLOT-UI slice 1 on `main` (T6, composition floor) | In Customize add "Time" to Repair order; the preview shows the rules line; publish. Link two sign-ins to Worker parties. As Ana: the button says "Clock in as Ana Ruiz"; tap; see the open row and the header. As Ben: Clock in. Ana clocks out from the header. Ben tries a second order: plain refusal naming him. Unlinked owner taps Clock in: "not linked" sentence |
| 2                    | Correct / Add / Void with reason, `time_worker_of`, stated-time overlap, `selfCorrect: ownOpenEnd`, minted `correct` permission, T8 (total footer, history popover, Show void), date-time prefill; `0136`; C9 (totals), C15, C19, C21                                                 | 1                                                         | Leave Ben open overnight; he is refused on Wednesday with a sentence naming the entry; as Carla correct the end to 17:10 with a reason; the list shows Corrected, Stated time and the original in history; total 17.45 h. Carla adds 08:00-17:00 for Ben on RO-1043: refused as overlapping |
| 3                    | `switch` and `allow`, the switch review variant, drafter kinds and evals, popup admits Tasks without `expectedRevision`; `0137`; C12, C22                                                                                                                                              | 2                                                         | Set "switch". Ben clocks into RO-1043: the review line names RO-1042; both close and open at the same second. Leave an entry open past 12 h: switch refuses and names it. Ask the assistant "techs can only be on one job at a time"                                       |
| 4                    | `limitTimeClockStates`, SQL check from the catalog, compiler admission, retired-state refusal; `0138`; C8, C8b                                                                                                                                                                        | 3; BOOKING-SLOT-UI slice 3 (T5)                           | Limit to In progress. Move an order to Done: Clock in disappears; someone already in can still Clock out                                                                                                                                                                      |
| 5 Critical (= X6 W4) | Labour rates, Approve / Unapprove / Reprice, frozen cost, rounding per person per record per day, `ownUnapproved`; `0139`; C16, C17, C28                                                                                                                                               | 4; X6 W4 dependencies (X7, X12)                           | Publish Ben's rate, approve his entry, see the cost; backdate a new rate; approved cost unchanged; Ben cannot approve his own stated end                                                                                                                                     |
| 6                    | Labour lines from approved entries, one source row per entry, quantity from summed seconds, invoiced lock; `0140`; C25                                                                                                                                                                | 5; X5-DOCGEN; BILLING-BINDINGS                            | Create invoice from RO-1042: one labour line per worker with approved hours; a second invoice adds none; Carla tries to correct an invoiced entry: refused naming the invoice                                                                                               |

Slices run in order: each replaces the whole `time_apply` body, so each is rebased on the one before. Corrections
come second so that a forgotten clock-out in slice 1 is fixable within one slice. Separate item, not in this chain:
`STAFF-WORKER-PICKER` (§2.3).

## 15. Not verified (cloud lane)

- That a minted `custom_` permission is grantable to a non-owner role (slice 1 pins it with a test first).
- That the composition validator and a registered capability's input contract admit a step with no
  `expectedRevision` (slice 1 pins it first).
- Which actor the assistant channel issues.
- Every grant to `north_star_identity` (grep of `db/migrations` only).
- Whether a child dataset can call a platform read function with no relation to the record (slice 1 confirms it on
  the dataset side; read-model wrappers exist, for example `booking-owner-usage.ts`).
- That a Customize lifecycle transition never needs to read time facts (assumed by `keepOpen`).
- No screen walkthrough.

## Design read amendments

All findings in `docs/execution/reviews/TIME-CLOCK-design-read.md` were checked against `origin/main` @
`79fdcdac3`. None is rejected. Where the read offered two fixes, the column says which one was taken and why.

| Item | Verified at (`origin/main`)                                                                                                                  | Change                                                                                                                                                                         |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1    | Design contradiction (old §7.2 vs door 5); no code                                                                                           | `switch` refuses `staleOpenEntry` when any open entry is past the limit (refusal chosen over a mark: a mark still totals invented hours); closes all others; C22; Q7; door 5   |
| 2    | Old §1/§6.2 (shared tablet, one tap, no name)                                                                                                | Labels and results name the server-resolved person (T7 `myName`); switch review variant; no shared-device mode in v1 (Q8, door 10)                                            |
| 3    | `0123:97-111`, session principal only at `0123:101`; link rows carry `linked_at`/`unlinked_at` (`0123:3-12`)                                 | New `time_worker_of(t,e,principal,at)` reads the link live at the stated start (§4.2); `worker.notLinkedAt`; C19; door 8                                                      |
| 4    | Old §4 rules (bounds only), old §8 step 9 (clock-in only)                                                                                    | Correct/add take the person lock and refuse overlap under `refuse`/`switch` (`overlapsOtherEntry`); C21                                                                       |
| 5    | `0073:125-143` (no row when undeclared), `0073:159-165` (refusing wrapper)                                                                   | `work_day`, calendar columns NOT NULL; `calendarUndeclared`; corrected start re-dates; C24                                                                                    |
| 6    | Old §5.2 default in the reader; `0050:202`, `0050:427` projection precedent                                                                 | Rules always a declared member, added with the first block; compiler and writer refuse without; rules live in the pinned release's capability payload; C23; door 9             |
| 7    | Old §14 (corrections slice 4), old preview sentence                                                                                          | Corrections are slice 2; mark and indicator in slice 1; slice 1 preview states only slice 1 behaviour                                                                         |
| 8    | `0050:429-435` (target re-derived and checked)                                                                                               | Clock out checks record, block, state, revision; archived check is clock-in only; `notThisRecord`, `entryChanged`; C18, C13 widened                                            |
| 9    | Old §5.2, §7.1                                                                                                                               | `ownUnapproved` admitted only with slice 5; stated bound blocks cost until approved by someone else (Q11, C28)                                                                |
| 10   | Arithmetic: 14,280 + 16,440 + 32,100 = 62,820 s = 17.45 h                                                                                    | Invoiced lock (Q9, door 13); `time_invoice_sources` one row per entry; quantity from summed seconds at a declared scale; totals 17.45 h; C25                                  |
| 11   | Old §6.4, §7.4                                                                                                                               | Clock out authorised by `principal_id` alone; indicator carries Clock out (slice 1); title hidden without read access; switch across companies stated; C20                    |
| 12   | `limitBookingStates`, `returnsToEntry`: zero matches in `.ts` on main; `lifecycle.ts:196`; `schemas.ts:2839`; `terms.ts:67-88`; `0050:247-251, 460-464`; executor `:344-349`; `AGENTS.md:114` | §2 split into "on main" and "designed elsewhere"; tier/confirmation corrected; `headsAt` is a copy in SQL; receipts compare four values; trust rows named                   |
| 13   | `0126_booking_exact_sets.sql:2` (full `CREATE OR REPLACE`)                                                                                  | Slices serialized 1→6, one migration each; Correct has its own offer rule (no T5 dependency)                                                                                   |
| 14   | `staff-identity-http.ts:206-209`; `0125:99, 118`; `staff-protocol.ts:48-53`; `schemas.ts:945-960, 1082-1135`; `popup-actions.ts:108-114, 265-271, 451`; `semantic-operation-gateway.ts:3177-3179, 2571-2575` | Picker is its own item; T8 named; `defaultFrom` extension named; `note` column; two source columns; two pinning tests first in slice 1; popup change sized honestly           |
| 15   | `billing-binding.ts:211-220`                                                                                                                 | `taskIds` non-null; first-party types are Q10; Customize entry §5.4; no-sign-in workers are door 10                                                                           |
| 16   | `workflow-gateway.ts:212-216` (AUTOMATION); `serving-gateways.ts:898-899` (HUMAN); `0050:398`                                                | Closed input key list; all open entries closed under switch; `greatest(now, latest end)`; partial unique index; `humanOnly`; writer is `north_star_internal.time_apply`       |
| 17   | Design logic (old C1 unreachable)                                                                                                            | C1 mutation removes the key list; asserts the code and the stored instant                                                                                                     |
| 18   | `0073:147` arithmetic                                                                                                                        | C6 uses Auckland 08:00 and a zone west of UTC                                                                                                                                 |
| 19   | Design logic                                                                                                                                 | C9 asserts row count in slice 1, totals in slice 2                                                                                                                             |
| 20   | Design logic                                                                                                                                 | C2 starts with the person row present, two connections held at a known point                                                                                                  |
| 21   | Design logic                                                                                                                                 | C10 asserts the first result and entry ID                                                                                                                                      |
| 22   | Old §4 (no table grants)                                                                                                                     | C5 runs as the table owner; C12 uses an advancing test clock                                                                                                                   |
| 23   | —                                                                                                                                            | Added C18-C27 (company, frozen worker, other record or block, stated overlap, stale switch, undeclared calendar, rules, indicator clock out)                                  |
| 24   | Packet record                                                                                                                                | Packet record updated: status, controls, "entry's person", claim 4, doors in Decisions                                                                                        |
