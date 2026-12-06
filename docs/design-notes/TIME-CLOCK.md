# TIME-CLOCK · Clocking in and out on any record

Design only (cloud lane, 2026-12-06). No product code, no migrations. Base `origin/main` at the time of the branch
cut. Inputs: `X6-WORKERS.md` (W1-W5), the merged W1 and W2-W5 code, `RENTAL-CUSTOMIZE-GAPS.md` rows S12, S15 and
S32, billing's dated selection, ADR-0094 stored decimals, the Customize patch vocabulary, the `bindRatePlan` and
booking member precedents, and the record-page Task design in `BOOKING-SLOT-UI.md` (branch
`packet/BOOKING-SLOT-UI-DESIGN`).

**Owner rulings (binding, 2026-12-06).** Building blocks, not features. One generic Customize block, _time entries
on a record_, that any record type can use: repair orders, fabrication jobs, handyman calls, deliveries. Never a
repair-only screen. Clock in and Clock out are generic Tasks on the record page. Plain-language sentences. The AI
drafter can propose it. Each business declares its own rules as settings: which states allow clocking, whether one
person may be clocked into two jobs at once. Nothing is hard-coded.

## 1. The problem in plain words

A rental business also repairs its equipment. Its owner built a **Repair order** record type in Customize, with the
states Open → In progress → Waiting for parts → Done → Invoiced. The owner wants to know who worked on each repair,
from when to when, and for how many hours. Later the owner wants to see what that labour cost at each technician's
rate and put the hours on the customer's invoice.

**Tuesday, repair order RO-1042 (a mini excavator with a hydraulic leak).**

- 08:02. Ana opens RO-1042 on the workshop tablet and taps **Clock in**. The page shows "You are clocked in since
  08:02". At the top of every page she now sees "Clocked in · RO-1042 · since 08:02".
- 08:15. Ben clocks in on the same order. The order's **Time** list shows two open rows: Ana since 08:02 and Ben
  since 08:15.
- 12:00. Ana taps **Clock out** for lunch. Her row closes as 08:02-12:00, 3.97 h. At 12:31 she taps **Clock in**
  again, and a new row opens. A lunch break is two entries with a gap between them, so there is no separate
  break concept.
- 12:40. Ben tries to clock in on RO-1043 without clocking out of RO-1042. The business chose "one job at a time",
  so he sees: "You are clocked in to RO-1042 since 08:15. Clock out there first." If the business had chosen
  "switch", the same tap would close RO-1042 at 12:40 and open RO-1043 at 12:40 in one step.
- 17:05. Ana clocks out. Ben goes home and **forgets**. At 21:00 his row is still open: "Open 12 h 45 min".
  On Wednesday morning, the workshop lead Carla opens the row and uses **Correct time**. She sets the end to 17:10
  and gives the reason "Forgot to clock out; left with Ana". The list now shows 08:15-17:10 with a "Corrected" mark.
  The original open row is still visible in its history, and nothing was deleted.
- Day totals on RO-1042: Ana 3.97 h + 4.57 h, Ben 8.92 h. Once approval and labour cost land (§9), Carla approves
  the entries. Each approved entry freezes the technician's rate for that work day and its cost.

The facts recorded are: **who** (the signed-in person and the worker record their sign-in is linked to), **which
record**, **from** and **to** as server instants, **hours** as whole seconds, and the **work day** in the company's
calendar. Every correction is a new revision with an author and a reason.

## 2. What exists and is reused

| Need                         | What exists (file:line)                                                                                                                                                                                                                                                                                                                                                              | Reuse                                                                                                                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who is signed in, as worker  | W1 link table `platform.staff_record_links`, append-only, two live unique indexes (`db/migrations/0123_staff_record_links.sql:3-26`). Locking resolver `platform.staff_linked_record()` (`0123:97-111`), granted to `north_star_runtime`. Lock-free read twin `staff_linked_record_read()` (`0125_staff_record_link_reads.sql:84-99`)                                                     | The clock-in writer calls the locking resolver in its own transaction. Its absence is `worker.notLinked` (X6 "Fields assigned at a move")                                                |
| Target eligibility           | `north_star_internal.staff_record_target` reads the release's `accountLinkTarget` (a Party with an active Worker role) under lock (`0123:30-50`). The compiler emits it (`packages/compiler/src/storage.ts:1556-1558, 1673`)                                                                                                                                                              | Unchanged. The worker on a time entry is the linked Party                                                                                                                                |
| Owner links a sign-in        | Staff page "Record ID to link to this staff ID / Link record" (`apps/api/src/staff-identity-http.ts:208`). The ceremony-gated writer `platform.staff_change_record_link` (`0125:19-57`). The boot check refuses serving roles that can write links (`apps/api/src/staff-protocol.ts:55-57`)                                                                                                 | Unchanged (§3)                                                                                                                                                                           |
| "Linked to" on the party     | `withAccountLinkState` (`packages/postgres-provider/src/account-link-read-model.ts:14-53`) over `platform.staff_record_link_state` (`0125:103-118`)                                                                                                                                                                                                                                       | The owner checks that a technician is linked before go-live                                                                                                                              |
| Viewer-bound values          | `CONTEXT_OPERAND_IDS.currentUser` / `currentRecord` (`packages/canonical-model/src/surface-presentation-schema.ts:83-101`), resolved per viewer by W5                                                                                                                                                                                                                                     | "My time" list (§6.4) and the pattern for "my open clock": the server resolves the viewer, and a client value is refused                                                                 |
| Server time, test clock      | `north_star_internal.booking_now()`, a private time source that tests replace (`0050_booking_commitments.sql:120-122`)                                                                                                                                                                                                                                                                   | `time_now()` has the same shape                                                                                                                                                          |
| Company work day             | `business_calendar_at(t,e,company,instant)` (`0073_business_calendar.sql:128`) and `business_day_of(zone,boundary,instant)` (`0073:147`). `module_civil_date` (`0113_company_civil_days.sql:16`) uses the zone only and ignores the company's day boundary                                                                                                                                 | Use `business_day_of` so that a company whose day starts at 04:00 dates a night shift correctly                                                                                          |
| Capability writer pattern    | `booking_apply`: request key and receipt, pinned release fence, operation read from the pinned catalog, principal checked against the actor, READ COMMITTED (`0050:398-430`, current body `0126_booking_exact_sets.sql:2`). Executor `packages/postgres-provider/src/booking-capability-executor.ts:303`                                                                                    | `time_apply` copies this skeleton                                                                                                                                                        |
| Dated rate selection         | `headsAt` orders by effective time, then publication time for same-date corrections (`packages/domain/src/billing/terms.ts:65-88`)                                                                                                                                                                                                                                                       | W4 labour rate (§9)                                                                                                                                                                      |
| Exact money                  | ADR-0094 stored decimals: quantize once by a declared mode (`docs/decisions/ADR-0094-...md`). X12 derived chains                                                                                                                                                                                                                                                                         | W4 cost = rate × seconds ÷ 3600, rounded once, half-even                                                                                                                                 |
| Record-page Task             | `compositionAction` with inputs, steps, bindings and conditions. Value sources `literal`, `record`, `selected`, `input`, `step`, `generated` (`packages/canonical-model/src/schemas.ts:826-847`). At most 24 actions (`schemas.ts:1280`; `RECORD_ACTION_DISPLAY_LIMIT`, `packages/customization/src/apply/shared.ts:66`). Child datasets, at most 12 (`schemas.ts:1279`, `:1082`) | Clock in / Clock out Tasks; the Time list is a child dataset                                                                                                                             |
| Customize writes a Task      | `bindRatePlan` writes Generate's Task: `recordComposition`, a duplicate-ID refusal, the action-limit refusal, and IDs derived from the recorded operation ID (`packages/customization/src/apply/billing-binding.ts:507-552`; `recordComposition` at `apply/editor.ts:118`). `declareBookingSlot` does the same in BOOKING-SLOT-UI §3.1                                                         | `addTimeEntries` follows it exactly                                                                                                                                                      |
| State rule as its own member | `limitBookingStates` (BOOKING-SLOT-UI §3.6). `statePrecondition` (`apply/editor.ts:191`). The check runs in SQL from the pinned catalog, after the receipt, under `FOR SHARE`                                                                                                                                                                                                              | `limitTimeClockStates` (§5.3)                                                                                                                                                            |
| Declared-read value source   | BOOKING-SLOT-UI T3 `{source:'booking', ...}`: an unavailable read throws, so no Task is offered. T6: catalog-marked refusals return to the entry step                                                                                                                                                                                                                                    | T7 `{source:'timeClock', ...}` (§6.1)                                                                                                                                                    |
| Drafter registry             | `DRAFTER_KINDS` plus dated `DRAFTER_EXCEPTIONS` (`packages/customization/src/ai-draft-kinds.ts:170-420`). Coverage fails closed. `CUSTOMIZATION_PATCH_KINDS` (`packages/customization/src/patch.ts:645`)                                                                                                                                                                                  | Three new kinds. The exception is dated in slice 1 and closed in slice 2                                                                                                                 |

### 2.1 Which X6 slices this needs first

- **W1 (merged) and W2 (merged) are enough for clocking.** The time entry needs the person's linked worker record,
  and `staff_linked_record()` already returns it under lock.
- **Is W1's link reachable today? By the owner, yes. By Customize, no, and that is by design.** An owner gives a
  Party the Worker role (W2 option) and then links a sign-in on the Staff page (`staff-identity-http.ts:208`).
  Customize cannot declare a link target or make a link: S15 refuses `declareStaffLink`, because the link is an
  owner-audited identity act and not a release member. The target is the first-party Party, so a tenant does not
  need to build a "Technician" type. Technicians are Parties with the Worker role (S12).
- **Minimal step that makes it usable: a record picker on the Staff page's link field.** Today the owner must paste
  a raw Party Record ID. This is a UX gap, not a blocker. It fits in slice 1 as a small bridge (AGENTS.md §7):
  a `reference` input over Parties with an active Worker role, using the same eligibility read. A second small
  bridge: X6-W2-W5's owed item (c), "the party page shows a holder name for a deactivated account". Clocking does
  not depend on it.
- **W3 (fields at transition) is not needed.** Time entries are their own facts, not stamped fields. The design
  shares W3's rules: one server instant read under the lock, a principal on every write, the company-calendar day.
- **W4 (labour rate and frozen cost) is the later slice of this design** (§9). Its X6 dependencies (W1, W2, X7, X12)
  stand.
- **W5 (merged) supplies the viewer binding.** A Customize-made "My time" view also needs audit build item 6(b)
  (S32: `saveListView` taking the viewer operand), which is owed today.

## 3. Options compared

| Option                                                                                                                                                                       | For                                                                                                                                                                                                                                                                                                                                                                                                                                         | Against                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Customize-only composition:** a "Time" line table on the record with two `addDateTimeField`s, a worker link, and W3-stamped start/end                                   | No new storage. Uses today's members                                                                                                                                                                                                                                                                                                                                                                                                        | Lines are edited through the record, so two technicians clocking at once collide on the record revision. A line's times are editable inputs, which means client time and silent edits of hours. There is no way to say "one open clock per person" across records, no append-only history, and no "my open clock" across records. A line cannot be closed by a different person under a rule |
| **B. Book the technician:** make the Party a bookable resource and treat clocking as the tracked fulfilment (Start/Return, `0059_booking_fulfilment.sql`) of a technician slot | Reuses booking's diary and its "one at a time" rule                                                                                                                                                                                                                                                                                                                                                                                         | A booking is a plan with holds and deadlines. Clocking records what actually happened, with no plan. A slot holds one live booking, so a lunch break or a second session needs a new booking. Two people on one job need two roles declared in advance. This mixes planned and actual time                                                                                                     |
| **C. A platform capability `time.entry/v1` with its own append-only facts, written by one SQL writer, and declared on any record type by one Customize member** (recommended) | Server time and server identity. Concurrency is safe under one per-person lock. Corrections are revisions. Rules are declared settings, enforced in SQL so the assistant and the API obey them too. Generic for every record type. Follows the booking pattern the code already reviews (`booking_apply`, receipts, pinned catalog). Feeds W4 and invoicing from stored facts                                                                    | A new capability, a migration and a reader floor (Critical set). New composition value source (T7)                                                                                                                                                                                                                                                                                       |

**Recommendation: C.** It is the only option that keeps hours from being silently wrong: clients cannot set the
instants, a correction never overwrites, and the overlap rule is enforced in one locked place. Option A remains
right for _planned_ hours ("estimate: 4 h") as an ordinary field, and nothing here prevents that.

## 4. The stored shape of a time entry

One capability, `northstar.time:capability.entries`, binding version `time.entry/v1`. Platform schema, forced RLS
by tenant and environment, `REVOKE ALL FROM PUBLIC`, and no direct grants. Only the SECURITY DEFINER writer and the
read functions touch the tables (0123's pattern).

**`platform.time_entry_revisions`** is append-only. A trigger refuses UPDATE, DELETE and TRUNCATE, as
`booking_history_immutable` does at `0050:114-118`.

| Column                                                 | Meaning                                                                                                                                                                          |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tenant_id, environment_id`                            | Scope (RLS)                                                                                                                                                                      |
| `entry_id uuid, revision int`                          | Primary key `(tenant_id, environment_id, entry_id, revision)`. Revision 1 is the clock-in                                                                                        |
| `block_id text`                                        | The declaring `addTimeEntries` block (§5.1). Its record type comes from it                                                                                                       |
| `company_id uuid`                                      | The record's owning company, read under lock at clock-in and frozen                                                                                                              |
| `entity_id text, record_id uuid`                       | The record worked on (generic type plus ID, as `staff_record_links` does)                                                                                                        |
| `principal_id uuid`                                    | The person (staff account) the entry is for. Frozen. FK to `platform.staff_accounts`                                                                                             |
| `worker_entity_id text, worker_record_id uuid`         | The linked worker at clock-in, from `staff_linked_record()`. Frozen, so a later relink keeps attribution                                                                         |
| `started_at timestamptz`                               | Server instant, truncated to the whole second                                                                                                                                    |
| `ended_at timestamptz NULL`                            | NULL while open. `CHECK (ended_at IS NULL OR ended_at >= started_at)`                                                                                                            |
| `seconds bigint NULL`                                  | `ended_at - started_at` in whole seconds. NULL while open. `CHECK` that it equals the difference                                                                                 |
| `work_day date`                                        | `business_day_of(zone, boundary, started_at)` from the company's calendar version in force at `started_at`                                                                       |
| `calendar_id uuid, calendar_version int`               | Which calendar version dated it                                                                                                                                                  |
| `state text`                                           | `open`, `closed` or `void`. Slice 5 adds `approved`                                                                                                                              |
| `cause text`                                           | `clockIn`, `clockOut`, `switchOut`, `correct`, `add`, `void`. Slice 5 adds `approve` and `reprice`                                                                               |
| `time_source text`                                     | `clock` (server instant) or `stated` (a person stated the instant in a correction). Kept per bound: `start_source`, `end_source`                                                 |
| `actor_principal_id uuid, recorded_at timestamptz`     | Who wrote this revision and when (server time). For a clock event, the actor equals `principal_id`                                                                               |
| `reason text NULL`                                     | Required for `correct`, `add` and `void` (1-200 characters)                                                                                                                      |
| `release_id uuid, request_key uuid`                    | Pinned release and idempotency key                                                                                                                                               |

**`platform.time_entry_heads`** is the current revision per entry: `entry_id`, `revision`, `state`, `principal_id`,
`record_id`, `started_at`, `ended_at`. Only the writer maintains it, in the same transaction, and it can be rebuilt
from the revisions. Every read uses it, so a total never sums superseded revisions (control C9).

**`platform.time_clock_people`** is one row per `(tenant, environment, principal)`, created on first use. The writer
locks it `FOR UPDATE` before it looks at open entries. This serializes one person's clock events across all records
and companies, as `booking_owner_cursors` does for owners (`0050:27-38`).

**`platform.time_receipts`** keys `(tenant, environment, request_key)` to the result, so a replay returns the first
answer and writes nothing.

Rules:

- **Append-only, corrections as revisions.** Nothing is updated or deleted. Void is a revision, and a voided entry
  still shows in the record's history.
- **Server time, never client time, for clock events.** The writer reads `north_star_internal.time_now()` once,
  after the person's lock, and truncates it to the second. Any `startedAt`, `endedAt` or `at` key in a clock-in or
  clock-out input is refused (`timeClock.clientTimeRefused`, control C1). Only `correct` and `add` take stated
  instants. They are marked `stated` and are bounded: not in the future, and end ≥ start.
- **Clock steps backwards.** If the host clock stepped back after clock-in (AGENTS.md §8: WSL steps about 2 s), the
  clock-out instant is `greatest(now, started_at)`. A duration is never negative (control C11). This is a business
  fact recorded from two instants, not timeout logic, so the monotonic-source rule does not apply. The time source
  is still injectable for tests.
- **Company calendar day.** `work_day` is dated by the start instant. It is never split at midnight (§7.3).
- **Hours.** Stored as whole `seconds`. Shown as hours to two decimals ("3.97 h") for display only. Rounding rules
  such as "to the next 6 minutes" belong to approval (§9) and never alter the stamps.

## 5. Customize patch kinds

All three are change-set members. Hash domains are versioned, as `booking.slot/v2` is. IDs are derived once at
draft and recorded in choices, so replay never re-derives them (Finding 8 precedent). The owner record type must be
`entityOwned` (company-owned) and built in Customize.

### 5.1 `addTimeEntries`: the block

```ts
export const TimeEntriesPatch = z.strictObject({
  kind: z.literal('addTimeEntries'),
  entityId: id, // the record type (repair order, job, call, delivery)
  blockId: id, // ns:time.<own>; permanent
  revision: id, // ns:revision.te_<sha256(['time.entries/v1', blockId, choices])>
  choices: z.strictObject({
    label: z.string().min(1).max(40), // "Time" (the list's heading)
    operationIds: z.strictObject({ clockIn: id, clockOut: id, correct: id.nullable() }), // correct: slice 4
    taskIds: z
      .strictObject({ clockIn: id, clockOut: id, correct: id.nullable() })
      .nullable(), // null: first-party owner, no Tasks
    entries: z.strictObject({ queryId: id, readPermission: id }), // the Time list read
    permissions: z.strictObject({ clock: id, correct: id.nullable() }),
  }),
});
```

Apply mints the following:

- The capability requirement `northstar.time:capability.entries` v1, with effect `recordMutation` (the `require(...)`
  call `bindRatePlan` uses at `billing-binding.ts:553`).
- The operations `<own>_clock_in` and `<own>_clock_out`, effect `registeredCapabilityEffect`, binding
  `{bindingVersion:'time.entry/v1', operation:'clockIn'|'clockOut', blockId}`.
- The read `<own>_time_entries` and its permission. Minted permissions only, under the `custom_` stem. Publishing
  grants nothing, and roles that hold every permission receive them (BOOKING-SLOT rule).
- The Clock in and Clock out Tasks and the Time child dataset on `<own>_detail` (§6).

It refuses with plain sentences:

- A first-party or not company-owned type: "Time entries need a company-owned record type you built."
- A second block on the same type: "Repair order already records time."
- Too many actions: "The Repair order page already shows 24 actions; time entries need 2 more."
- Too many child lists: "The Repair order page already shows 12 lists."

Preview sentences:

- "Adds to the Repair order page: Clock in, Clock out and a Time list."
- "New permissions: Clock in on Repair orders; See Repair order time. Roles with every permission receive them; no
  other role does."
- "People clock in as the worker their sign-in is linked to. Link sign-ins on the Staff page."

### 5.2 `setTimeClockRules`: the business's rules (tenant-wide)

```ts
export const TimeClockRulesPatch = z.strictObject({
  kind: z.literal('setTimeClockRules'),
  revision: id, // ns:revision.tcr_<sha256(['time.rules/v1', choices])>
  choices: z.strictObject({
    overlap: z.enum(['refuse', 'switch', 'allow']), // one job at a time / move me / allow several
    flagOpenAfterHours: z.int().min(1).max(24).nullable(), // "Open too long" mark; null: never
    selfCorrect: z.enum(['none', 'ownOpenEnd', 'ownUnapproved']), // what a person may correct on their own entries
  }),
});
```

The rules are **tenant-wide, because the person is tenant-wide.** A Party worker is shared across companies (X6
"Account and record"), so "may Ben be on two jobs at once" can have only one answer. A per-type setting would
contradict itself when Ben moves from a repair order (refuse) to a delivery (allow). Only one active rules member is
allowed. A new one supersedes it and is replayed in order. **With no rules declared, the default is `refuse`, `12`
and `ownOpenEnd`.** The default is written in the binding's reader so that no release carries an implicit rule; the
preview states it on the first `addTimeEntries`: "Until you set time rules: one job at a time; entries open more than
12 hours are marked; a person may set the end of their own open entry."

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

This is the `limitBookingStates` pattern. Apply writes `precondition` (any-of `statePrecondition`) on
`<own>_clock_in` only. **Clock out, correct and void are never limited**, so a person can always stop their clock
(control C8b). `time_apply` checks the precondition in SQL from the pinned catalog, after the receipt lookup, with
the record row read `FOR SHARE` (control C8). The compiler admits exactly that shape on `clockIn`. It refuses a
listed state that the lifecycle no longer has: "The Repair order time rule lists Waiting for parts, which the Repair
order lifecycle no longer has. Change the rule first." Example preview: "People can clock in on a Repair order only
while it is In progress. Clock out is always allowed."

### 5.4 Drafter

Slice 1 adds `addTimeEntries` to `DRAFTER_EXCEPTIONS`, dated and owned by slice 2, as `bindRatePlan` does at
`ai-draft-kinds.ts:414-420`. Slice 2 adds choice drafts (rule 10: the model picks only offered IDs):

- `addTimeEntries: {entityId, label?}`. Guidance: "Let people clock in and out on a record type you built, recording
  who worked, from when to when, and hours. Use for repair orders, jobs, service calls, deliveries: any work done on
  a record. One per record type."
- `setTimeClockRules: {overlap, flagOpenAfterHours?, selfCorrect?}`. Guidance: "How clocking works for the whole
  business: may one person be clocked into two records at once (refuse, switch, allow), after how many hours an
  open entry is marked, and what people may correct on their own entries."
- `limitTimeClockStates: {action:'limit', blockId, states:[labels]} | {action:'open', blockId}`. Guidance: "Say in
  which states people may clock in. Clock out is always allowed."

Eval cases:

- TC01: "Technicians clock in and out on repair orders." Expect `addTimeEntries`.
- TC02: "A tech can only be on one job at a time; moving to another job should clock them off the first." Expect
  `setTimeClockRules{overlap:'switch'}`.
- TC03: "Only allow clocking while the repair is In progress." Expect `limitTimeClockStates`.
- TC04: "Track hours on fabrication jobs and deliveries too." Expect two `addTimeEntries` in a change set.
- TC05: "Only let techs see their own hours." Expect the W5 disclosure, not a restriction: "Filtered to you. Others
  with access can see these records." Row access stays a separate decision.

## 6. Record page, Tasks and indicator

### 6.1 One generic Task extension: T7, the time-clock value source

`compositionValue` gains
`{source:'timeClock', blockId, field:'myOpenEntryId'|'myOpenRevision'|'myOpenSince'|'myOpenElsewhere'}`. The values
are resolved on the server for the viewer, from one read per record page (`time_my_open_entries()`, §6.3):

- `myOpenEntryId`, `myOpenRevision` and `myOpenSince` describe the viewer's open entry **on this record**, or are
  `null` if there is none.
- `myOpenElsewhere` is the record title of the viewer's open entry on another record, or `null`.

As with T3, if the read is unavailable, every T7 value is unavailable (throws), so no Clock Task is offered. The
page then says "Time could not be read. Try again." A client never supplies these values. This is an optional v6
key under a raised composition floor (ADR-0047 §7 pattern). It is generic: any Task can read "is the viewer clocked
in here", for example a "Finish repair" Task that asks for clock-out first.

**Serialization:** T7 edits the same composition schema and the floor that BOOKING-SLOT-UI slice 1 raises (T1, T3,
T6). This vertical's slice 1 runs **after** BOOKING-SLOT-UI slice 1 is on `main` and reuses its T6 catalog marks.
Running both at once would be a STOP (b) collision.

### 6.2 The two Tasks (plus Correct in slice 4)

| Task                                | Inputs                                                                            | Step bindings                                                                                                                                          | Conditions (all must hold)        |
| ----------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- |
| **Clock in**                        | none                                                                              | `recordId` ← record                                                                                                                                    | `myOpenEntryId` equals `null`     |
| **Clock out**                       | Note (text, optional, ≤ 200)                                                      | `recordId` ← record; `arguments.entryId` ← T7 `myOpenEntryId`; `arguments.entryRevision` ← T7 `myOpenRevision`; `arguments.note` ← input              | `myOpenEntryId` notEquals `null`  |
| **Correct time** (slice 4, a row Task on the Time list) | Start, End (date-time, prefilled), Reason (required)                 | `arguments.entryId` / `entryRevision` ← selected row; `arguments.startedAt`, `endedAt`, `reason` ← inputs                                               | the T5 offer rule                 |

- **No `expectedRevision` on the record.** Clocking changes no record field and does not move its revision, so an
  unrelated edit of the order never refuses a clock. The stale check that matters is the entry's own revision.
- **Clock in is a single-step, no-input Task with confirmation `o0`**, so it runs in one tap with no review step:
  a person clocks in for themselves at a server instant they cannot change. Clock out has a review step only when
  the note is filled. The Task labels are generic ("Clock in", "Clock out"). The owner may relabel one through the
  popup block once the popup filter learns declared-read sources (BOOKING-SLOT-UI §3.7 extends `availablePopups`
  for T3, and T7 joins it in slice 2). The popup block today lists Tasks that bind `recordId` and
  `expectedRevision` (`canonical-model/src/popup-actions.ts:254-311`). Admitting a Task without `expectedRevision`
  is a one-line popup rule, and it lands in slice 2.
- With overlap `refuse` and `myOpenElsewhere` set, Clock in is still offered. A tap answers
  `timeClock.alreadyClockedIn` with its sentence and a link to the other record, which is clearer than a hidden
  button. With `switch`, the Task's review line says "This also clocks you out of RO-1042."

### 6.3 The Time list on the record page

This is a child dataset of `<own>_detail` over the read `<own>_time_entries(recordId)`. It has these columns:

- **Who**: the worker's name, and the sign-in name when it differs.
- **Day**: `work_day`.
- **From** and **To**: shown in the company zone, with "+1 day" when To falls on a later calendar day.
- **Hours**.
- **Status**: Open · Closed · Corrected · Void · (later) Approved.
- A mark: "Open too long" past `flagOpenAfterHours`, "Stated time" when either bound is `stated`.

Below the table: "Total 17.46 h (open entries count up to now and are not in the total)". Each row has a history
popover listing every revision with its actor, time and reason. Open rows show the running time, computed by the
client from the server's `started_at`. That running figure is display only and is never written back. Void rows are
hidden by a "Show void" toggle. Reads run under the record's own company and read grant plus the minted read
permission. A viewer without the permission sees no list and no Clock Tasks.

### 6.4 "My open clock" indicator and "My time"

- **Indicator (app shell, slice 2).** One read per page load, `platform.time_my_open_entries()`. It resolves the
  principal from the trusted request context, like W5, and takes no client argument. It shows
  "Clocked in · RO-1042 · since 08:02", linking to the record where Clock out is. If there are several (overlap
  `allow`): "Clocked in to 2 records". Past the flag: "Clocked in for 12 h 45 min. Forgot to clock out?" If the
  person is not linked, nothing is shown. The indicator is generic: any block's entries feed it. It never shows
  another person's entry (control C14).
- **"My time" list.** A list over the entries read, filtered with the W5 viewer operand (`currentUser`). The
  mechanism exists. The Customize way to save it is S32 (audit build item 6(b)) and is not repeated here.

## 7. Edge cases

1. **Forgotten clock-out.** Nothing closes automatically, because inventing hours is silent harm. The entry stays
   open and is marked after `flagOpenAfterHours`, and the indicator nags. **Who may fix it:**
   - The person may tap Clock out (now).
   - With `selfCorrect: ownOpenEnd` (the default), the person may set the end of their own open entry to a stated
     earlier instant, with a reason.
   - Anyone holding the minted `correct` permission (slice 4; owners and leads by role) may correct, add or void
     any entry in companies they can access.
   - Every correction is a revision with `stated` source, actor and reason. A person can never correct someone
     else's entry without the permission, and never the start of their own unless `ownUnapproved`.
2. **Clocking into two records.** Governed by `overlap`.
   - `refuse`: `timeClock.alreadyClockedIn`, "You are clocked in to {record} since {time}. Clock out there first."
   - `switch`: one transaction under the person's lock closes the open entry with cause `switchOut` at instant T and
     opens the new one at the same T. There is no gap and no overlap (control C12). The result names both entries.
   - `allow`: both stay open. The indicator says so.
   - In every mode, clocking into the **same** record twice refuses: "You are already clocked in here since {time}."
3. **Across midnight or the company-day boundary.** One entry, dated by `work_day` of its start in the company
   calendar, honouring the company's `business_day_boundary` (`0073:147`). A 22:00-02:00 shift is one entry on the
   start day. If the company's day starts at 04:00, a 02:00-06:00 entry is dated the previous business day. A
   calendar version change mid-entry does not re-date it, because the version is frozen. DST: seconds come from
   instants, so a fall-back night correctly counts 1 hour more. Splitting at midnight for payroll is out of v1
   (owner question Q4).
4. **Unlinked person.** Clock in refuses `worker.notLinked`: "Your sign-in is not linked to a worker. Ask an owner to
   link it on the Staff page." No row is written. Clock out of one's **own** open entry is allowed even after an
   unlink: it checks `principal_id`, not the link, so an unlink never traps an open clock. A deactivated account
   cannot sign in, so a lead closes the entry by correction.
5. **Record moved to a state that forbids clocking while someone is in.** v1 `whenLeft: keepOpen`: the entry stays
   open, the Time list marks it "Clocked in while Done", and Clock out works. Future options are listed as Q3
   (`refuseMove`, `clockOut`). Both need the lifecycle transition to read time facts, a coupling v1 avoids.
6. **Deleted or archived record.** Business data has no hard delete (AGENTS.md §5). An archived record refuses Clock
   in with `timeClock.recordArchived`: "This Repair order is archived. Time cannot be added." Clock out and
   correction still work, and entries stay readable on the archived record. The record row is read `FOR SHARE` at
   clock-in, so an archive and a clock-in cannot both commit as if the other had not happened.
7. **Two companies.** `company_id` is the record's, frozen at clock-in. Reads require the viewer's access to that
   company (staff company memberships, `0118`), so company A's lead never sees company B's entries (control C4).
   The overlap rule spans companies because the person is one. W4 rates are per company. An entry costs at the
   rate of its own company on its own work day.
8. **Replay and double tap.** The same request key returns the stored receipt (control C10). A second Clock out
   with a stale `entryRevision` answers `timeClock.alreadyClockedOut`: "You already clocked out at {time}." The
   Task then re-reads.
9. **Block or permission retired, release changes.** Retirement of a block is out of v1. A later member would retire
   Clock in and keep Clock out and correction active, the booking recovery rule. Entries keep `block_id` and
   `release_id`.
10. **Assistant and API.** They use the same operations and the same SQL checks: client time refused, state limit,
    overlap. The assistant can clock a person in only as that person. "Clock Ben in" by someone else is not an
    operation in v1 (Q5).

Refusal codes registered in `message-catalog.ts`, each with one sentence and marked `returnsToEntry` where an input
fixes it (T6):

- `worker.notLinked`
- `timeClock.alreadyClockedIn`
- `timeClock.alreadyHere`
- `timeClock.alreadyClockedOut`
- `timeClock.recordArchived`
- `timeClock.stateNotAllowed` ("Clocking in is allowed only while a Repair order is In progress.")
- `timeClock.clientTimeRefused`
- `timeClock.statedTimeInvalid` ("The end must be after the start and not in the future.")
- `timeClock.notYourEntry`
- `timeClock.correctionReasonRequired`

## 8. The writer, `time_apply`

`platform.time_apply(r, expected_fence, action, key, input, actor)` is SECURITY DEFINER, READ COMMITTED,
`SET timezone='UTC'`. Its order follows `booking_apply`:

1. Check the principal against the actor and the request ID.
2. Hold the release pointer `FOR SHARE` at the fence.
3. Read the operation from the pinned catalog. It must carry `time.entry/v1`.
4. Look up the receipt. If one exists, return it.
5. Read the record row `FOR SHARE`. Check that it is live, not archived, and in the operation's company; read the
   company.
6. Clock in only: evaluate the state precondition from the catalog.
7. Clock in only: resolve `staff_linked_record()`; if empty, `worker.notLinked`.
8. Lock `time_clock_people` `FOR UPDATE`.
9. Read the person's open heads and apply `overlap`.
10. `now := date_trunc('second', time_now())`.
11. Compute `work_day` from `business_calendar_at` and `business_day_of`.
12. Insert the revision(s), upsert the head(s), write the receipt.

Clock out checks `head.principal_id = principal` and `head.revision = entryRevision`. Correction (slice 4) checks the
minted permission in the record's company, or `selfCorrect` for the person's own entry.

## 9. Approval and labour cost (later slice = X6 W4), and invoicing

- **Labour rate** (W4, unchanged from X6 "Dated cost"): a company-owned, append-only, dated rate per worker record,
  selected with `headsAt` on the entry's `work_day`: the latest effective start on or before it, and the latest
  publication for a same-date correction. Functional currency.
- **Approve time**: a Task on the Time list (row or "Approve all closed"), held by a minted `approve` permission,
  optionally through the X30 approval block. It writes an `approve` revision that freezes:
  - the rate row ID, value and currency;
  - `seconds`;
  - the declared rounding rule (none, or up/nearest to 1/6/15 minutes: a W4 setting on `setTimeClockRules`);
  - the billable seconds after rounding;
  - cost = rate × billable seconds ÷ 3600, quantized once, half-even, to the currency exponent (ADR-0094).

  A missing rate refuses with `rate.missing`: "Ben has no labour rate in Rental Co on 8 Dec 2026." A later backdated
  rate leaves approved cost intact. **Reprice** is an explicit visible revision. Correcting an approved entry first
  needs **Unapprove** (with permission and reason), which writes a revision.
- **Feeds invoicing.** Approved entries are a source of **labour lines** through X5-DOCGEN (audit build item 7):
  "create invoice from repair order" adds a line per worker or per entry, with quantity = billable hours. The
  **price** comes from the customer's billing rate plan or price list (`bindRatePlan`, BILLING-BINDINGS). It never
  comes from the cost rate. The supply seam (`BILLING-SUPPLY-SEAM.md`) carries `entry_id`s as the line's source, so
  an entry is invoiced at most once, enforced by a unique source key, the X5 rule. Labour cost to the ledger (WIP or
  cost of service by cost object, X21) is a further optional slice and is not designed here.

## 10. Migrations (provisional numbers; contiguous; the orchestrator assigns at integration)

`main` ends at `0127`. BOOKING-SLOT-UI holds provisional `0133`/`0134`. Each number here is a placeholder, renumbered
by `scripts/renumber-migrations.mjs`.

| Provisional | Slice | Content                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0135_time_entries.sql` | 1 | Four tables and RLS. Append-only triggers. `time_now()`. `time_apply` for clockIn and clockOut. Reads `time_entries_for_record`, `time_my_open_entries`. Grants: execute to `north_star_runtime` only. No table grants. Boot check addition: serving and workflow roles have no INSERT, UPDATE or DELETE on the four tables (`staff-protocol.ts:51-62` pattern). The `refuse` default when no rules are declared |
| `0136_time_clock_rules.sql` | 2-3 | `time_apply` reads `setTimeClockRules` (switch, allow, flag) and the clock-in state precondition from the pinned catalog                                                                                                                                                                                                                                                                                                              |
| `0137_time_corrections.sql` | 4 | `correct`, `add` and `void` actions, the `stated` source, and the permission and `selfCorrect` checks                                                                                                                                                                                                                                                                                                                                 |
| `0138_labour_rates.sql` | 5 (W4) | The company labour rate publication table (append-only), and `approve`, `unapprove` and `reprice` revisions with frozen cost columns                                                                                                                                                                                                                                                                                                  |

Reader floors (constant names cited at build, numbers at merge): a **capability floor** for `time.entry/v1` (an older
executor must refuse a declaring release, not ignore it, per ADR-0074's actual-older-binary rule), and the
**composition floor** for T7. Each key is optional and additive. Absence keeps historical bytes. Pre-tenant
(ADR-0066), a refused storage change re-baselines.

## 11. One-way doors for the owner

These are rulings on time, money or identity that survive a lineage reset (STOP (a)). Each is listed with a
recommendation. The design proceeds on the recommendation.

1. **Clock events use server time only. People state times only in an audited correction.** Recommend yes.
2. **An entry is never split. Its work day is the company business day of its start, honouring the company's day
   boundary.** Recommend yes. Payroll splitting can come later as a derived view.
3. **Raw duration is whole seconds. Rounding happens only at approval, once, by a declared rule, and cost is rounded
   half-even once.** Recommend yes.
4. **Corrections are revisions, never edits or deletes. Void instead of delete.** Recommend yes.
5. **Nothing closes an open clock automatically.** Recommend yes. The flag and the lead's correction instead.
6. **The overlap rule is tenant-wide, because the worker is tenant-wide.** Rates are per company. Recommend yes.
7. **The capability ID `northstar.time:capability.entries`, binding `time.entry/v1`, and `blockId` per type are
   permanent names.** Recommend accepting.
8. **The person on an entry is the signed-in principal plus their linked worker, frozen at clock-in.** Recommend yes.

## 12. Owner questions (each has a recommendation; nothing waits)

- **Q1** Default overlap when undeclared: `refuse` (recommended), `switch` or `allow`?
- **Q2** Default `selfCorrect`: `ownOpenEnd` (recommended). It fixes a forgotten clock-out without a lead and
  cannot touch the start.
- **Q3** Record leaves an allowed state while someone is clocked in: v1 `keepOpen` (recommended). Later options:
  `refuseMove` ("Ana is still clocked in") or `clockOut` (closes at the transition instant, cause `stateLeft`).
- **Q4** Split entries at the company day boundary? Recommend no (one-way door 2).
- **Q5** May a lead clock someone else in or out live (not by correction)? Recommend no in v1. A lead uses "Add
  time" (slice 4) with a reason.
- **Q6** Should a clock in also require a booking of that person on the record (BOOKING-SLOT technician role)?
  Recommend no. Possible later as a declared condition using T3 + T7.

## 13. Test plan

**Silent-harm controls** (`test/evidence/TIME-CLOCK-S<n>.expected-red.json`). Each control names a mutation and the
assertion that turns red.

| #   | Claim                                                       | Mutation → red                                                                                     | Slice |
| --- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----- |
| C1  | Clock instants are server instants                          | Writer reads `input.startedAt` → test supplying 07:00 sees 07:00 stored                            | 1     |
| C2  | One open clock per person under `refuse`, even concurrently | Drop the `time_clock_people FOR UPDATE` → two parallel clock-ins on two records both open          | 1     |
| C3  | Only the entry's person clocks it out                       | Remove the `principal_id` check → Ben closes Ana's entry                                           | 1     |
| C4  | Company boundary on reads                                   | Remove the company filter in `time_entries_for_record` → company A lead sees company B rows        | 1     |
| C5  | Revisions are append-only                                   | Drop the trigger → UPDATE of `ended_at` succeeds                                                   | 1     |
| C6  | Work day uses the company calendar and boundary             | Use the UTC date → an Auckland 23:30 entry dated the next day; a 04:00-boundary 02:00 entry misdated | 1     |
| C7  | An unlinked human writes nothing                            | Skip the link resolve → row written with a NULL worker                                             | 1     |
| C9  | Totals read heads only                                      | Sum the revisions table → a corrected entry counted twice                                          | 1     |
| C10 | Replay writes once                                          | Remove the receipt lookup → double tap makes two entries                                           | 1     |
| C11 | Duration never negative                                     | Remove `greatest` with an injected clock stepping back 2 s → CHECK violation or negative seconds    | 1     |
| C13 | Archived record refuses clock in; clock out still works     | Drop the archived predicate → clock in on an archived record succeeds                              | 1     |
| C14 | The indicator shows only the viewer's own entries           | Resolve by a client principal → Ben sees Ana's clock                                               | 2     |
| C12 | `switch` closes and opens at one instant                    | Read `time_now()` twice → a gap or overlap between the two entries                                 | 2     |
| C8  | State limit enforced in SQL                                 | Skip the precondition check → the API clocks in on a Done order                                    | 3     |
| C8b | Clock out never limited                                     | Write the precondition on clock out → a person is trapped in Done                                  | 3     |
| C15 | Correction keeps the original and needs permission          | Correction overwrites the head without a revision, or skips the permission → history lost or a worker edits another's hours | 4     |
| C16 | Approved cost frozen                                        | Recompute cost on read → a backdated rate changes approved cost                                    | 5     |
| C17 | Rate selection at the company-day boundary, same-date correction | Use `started_at::date` or the first publication → wrong rate                                  | 5     |

**Ordinary tests:**

- The parse, apply and compile round trip for each member, with golden output and replay byte-equality.
- Preview sentences.
- The refusal sentences.
- Drafter coverage and eval cases TC01-TC05.
- Task offer and hide by T7 state; an unreadable T7 offers no Task.
- Time list totals with open entries excluded.
- DST fall-back duration.
- The audit test `test/unit/rental-customize-discovery.test.ts` gains a step "Repair order records time", which
  flips from refused to accepted in slice 1.

## 14. Slices (smallest first)

| Slice      | Deliverable                                                                                                                                                                                                                                                                                                                                                                                                                                   | Depends on                                    | Test it yourself (≤ 10 min)                                                                                                                                                                                                                                                                                                |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Critical | `0135`; `time_apply` clock in/out with the `refuse` default; `addTimeEntries` (Tasks, Time list, permissions, preview); T7 value source; refusal sentences; Staff-page worker picker (bridge); drafter exception; C1-C7, C9-C11, C13                                                                                                                                                                                                           | BOOKING-SLOT-UI slice 1 on `main` (T6, composition floor) | In Customize add "Time" to Repair order and publish. Link two sign-ins to Worker parties. As Ana: Clock in, see the open row; as Ben: Clock in. Ana clocks out: row shows hours. Ben tries a second order: plain refusal. Unlinked owner taps Clock in: "not linked" sentence                                                 |
| 2          | `setTimeClockRules` (switch, allow, flag) in `0136`; "my open clock" indicator; drafter kinds and evals; popup admits T7 Tasks; C12, C14                                                                                                                                                                                                                                                                                                      | 1                                             | Set "switch". Ben clocks into RO-1043: RO-1042 closes at the same minute. Header shows "Clocked in · RO-1043". Ask the assistant "techs can only be on one job at a time"                                                                                                                                                  |
| 3          | `limitTimeClockStates`, SQL check from the catalog, compiler admission, retired-state refusal; C8, C8b                                                                                                                                                                                                                                                                                                                                        | 2; BOOKING-SLOT-UI slice 3 (T5) for the hidden button | Limit to In progress. Move an order to Done: Clock in disappears; someone already in can still Clock out                                                                                                                                                                                                                   |
| 4          | Correct / Add / Void with reason, `selfCorrect`, minted `correct` permission, history popover; `0137`; C15                                                                                                                                                                                                                                                                                                                                    | 1                                             | Leave Ben open overnight; as Carla correct the end to 17:10 with a reason; list shows Corrected and the original in history; Ben cannot correct Ana                                                                                                                                                                         |
| 5 Critical (= X6 W4) | Labour rates, Approve / Unapprove / Reprice, frozen cost; `0138`; C16, C17                                                                                                                                                                                                                                                                                                                                                    | 4; X6 W4 dependencies (X7, X12)               | Publish Ben's rate, approve his entry, see the cost; backdate a new rate; approved cost unchanged; "Reprice" shows a new revision                                                                                                                                                                                           |
| 6          | Labour lines on the invoice from approved entries                                                                                                                                                                                                                                                                                                                                                                                             | 5; X5-DOCGEN; BILLING-BINDINGS                | Create invoice from RO-1042: one labour line per worker with approved hours; a second invoice adds none                                                                                                                                                                                                                    |

Slices 2 and 4 can run in parallel after 1 (no shared mount beyond the writer's migration chain, which serializes by
number only). Slice 1 mounts the composition schema and therefore runs after BOOKING-SLOT-UI slice 1.

## 15. Not verified (cloud lane)

- That a minted `custom_` permission is grantable to a non-owner role today (the same gap BOOKING-SLOT-DESIGN
  lists).
- That a Customize lifecycle transition never needs to read time facts (assumed by `keepOpen`).
- The exact message-catalog `returnsToEntry` mark lands with BOOKING-SLOT-UI slice 1 as designed.
- No screen walkthrough.
