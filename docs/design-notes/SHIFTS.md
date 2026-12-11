# SHIFTS · Work schedules, breaks and time off as Customize building blocks

**Status: AMENDED (2026-12-10; design read BUILD WITH AMENDMENTS A1-A15 folded, see §17).** Base
`origin/main` `506750fd` (after BOOKING-START-GUARD-1, PR #228). Inputs: `TIME-CLOCK.md` and its integrated slice 1
(`TIME-CLOCK-1`, migration `0133`), `WORK-LOG.md` / `WORK-LOG-1` (`0134`), `X6-WORKERS.md` (worker link, W5
viewer-bound lists), `X17-DISPATCH.md` (Calendar resource rows over Booking diaries), `BOOKING-SLOT.md` (bookable
resources, slots, `declareResourceBlock`), `UNIT-DOWN.md`, `X30-APPROVAL-BLOCK.md`, `LINKED-STEP.md`.

**Owner rulings in force:** building blocks, not features (nothing names shift, technician, vacation or repair in
code; renaming every type, field and role gives the same behaviour); plain sentences; a company never sees another
company's data; elapsed time from instants, never from wall clocks; no hard delete of business data; stored entries
are never rewritten silently.

## 1. What shops and yards ask for

Repair shops and rental yards on the live reference app ask for four things. Each is shown in a rental yard; the
same blocks serve a fabricator (two rotating crews on a mill), a carrier (drivers on 4-on/4-off) and a handyman
business (part-day appointments off).

1. **Shift patterns.** Techs work "four tens", Monday to Thursday 06:00–16:30 with a 30-minute unpaid lunch. Yard
   crews rotate: one week days (07:00–15:30), one week nights (22:00–06:30). A lead puts Bea on 4x10 from 4 Jan and
   gives her one extra Friday shift on 15 Jan.
2. **Breaks.** Some shops say "an unpaid lunch stops the clock: clock out and back in". Others say "nobody clocks
   out for lunch; take 30 minutes off any day over 6 hours". Paid 15-minute rests are never deducted. Either way, a
   timesheet must show the deducted time as its own line, not a silently shorter entry.
3. **Time off.** Bea asks for vacation Tue 15 – Thu 17 Dec, or for 13:00–17:00 on Friday for an appointment. Ivo
   phones in sick today. A lead approves or declines. Approved time off counts as paid hours from Bea's schedule.
4. **Dispatch knows.** The dispatcher holding Bea for job R-204 on Wednesday must be stopped if Bea is on approved
   vacation, and warned if she is off shift that day or has a request waiting.

## 2. What exists on main (cited at `506750fd`)

- **Time entries** (TIME-CLOCK-1): append-only `platform.time_entry_revisions` with whole `seconds`, `work_day`
  dated in the company calendar, heads, receipts (`db/migrations/0133_time_entries.sql:18-61`); writer
  `north_star_internal.time_apply` (`0133:201`); reads `platform.time_my_open_entries` (`0133:372`) and
  `platform.time_entries_for_record` (`0133:398`). Tenant-wide rules member `setTimeClockRules`
  (`packages/customization/src/time-clock.ts:66`). Approval and labour cost are TIME-CLOCK slice 5, not on main.
- **Booking diaries.** `platform.booking_commitments` with the diary exclusion
  `EXCLUDE USING gist (resource_key WITH =, occupied_interval WITH &&)`; the live constraint is the one re-added by
  `db/migrations/0088_booking_class_reservation.sql:80-82` (hold, confirmed, inUse; `recordOutage` excluded) — the
  original text at `0050:71` is superseded. A unit hold also locks every class the worker belongs to (`0088:190-198`);
  writer `north_star_internal.booking_apply` (`0126_booking_exact_sets.sql:2`), which maps the exclusion to
  `booking.noLongerAvailable` (`0126:242`). A shared worker has one diary across companies (X17 "Who can see a row").
- **Bookable resources and slots.** `declareBookableResource` / `declareBookingSlot`; the owner must be
  `entityOwned` (`packages/customization/src/booking-slot.ts:412-425`); the v1/v2 slot shapes fix `fulfilment:
  'scheduled'` and `maxBackdateDays: 0` (`booking-slot.ts:89-90`), the v3 shape already admits `tracked` and
  `0..max` (`booking-slot.ts:131-142`). `maxBackdateDays` bounds a **hand-over's effective instant** only
  (`0126:224`); it never bounds a Hold's start. On Hold, `booking_resolve_window` refuses `end <= now`, a `time`
  start before now and a `date` start before today (`0053:80-86`, called at `0126:189`); interval kind `now` starts
  at the writer's own decision instant (`0053:65`, `:77`). `declareBookingSlot` mints Hold, Confirm, Cancel and
  Change hours on the owner's WRITE permission (`booking-slot.ts:977`), Hold with confirmation `none` (`:981`), and
  puts Hold, Confirm and Cancel as Tasks on any Customize owner page (`:550`). Confirm needs a single-use grant on
  exact command bytes (`0126:94-108`), attested only by the issuer login (`0053:32`, `0105:68-69`); there is no
  one-step `book` verb (`booking-binding-schema.ts:55-61`, `booking-slot.ts:96-101`). The executor's second-possession
  refusal runs only in TypeScript (`booking-capability-executor.ts:242-299`, called at `:469`), on the stated ground
  that every creator passes through it (`:225-229`). A scheduled confirmed booking is completed by any diary writer
  once its agreed end passes (`0059:95-101`, `:385-405`; `0088:395-401`), and a closed booking refuses every command
  but a correction (`0126:215-217`).
  A Party can be the resource (`BOOKING-SLOT.md` §3.6), narrowed to workers by `declareResourceEligibility`.
- **Resource blocks.** `declareResourceBlock` (`packages/customization/src/booking-rules.ts:43-47`) compiles
  `resourceBlocks: {fieldId, values}` (`booking-binding-schema.ts:34-40`): "the resource's own stored enum is one of
  these values", evaluated **undated** at the decision instant (`0090_booking_resource_blocks.sql:1-42`, company-
  scoped by `0131_booking_member_blocks.sql:1-30`). Dated unavailability today exists only as a class-member
  `recordOutage` commitment (`0131:120-125`, `booking-binding-schema.ts:184-195`).
- **Approval.** `requireApproval` on one lifecycle action, `requesterMayDecide` (`packages/customization/src/patch.ts:332-361`),
  runtime `platform.record_move_approvals` (`0119_record_move_approvals.sql:26`, decide `:240`). For a move,
  `move_approval_decide` **only records the decision** (`0119:240-284`; gateway `serving-gateways.ts:478-485`); the
  decision is consumed later in the move's own transaction (`0119:363-401`). Only a proposed change is applied as the
  decider in one transaction (`serving-gateways.ts:448-476`).
- **A move that also does a booking step.** `addLinkedStep` (`patch.ts:369-388`, apply `apply/linked-step.ts:38`,
  runner `packages/postgres-provider/src/linked-step-runner.ts`: `prepareLinkedSteps` at `:357` runs **before** the
  transaction and attests (`:425`); `runLinkedSteps` at `:468` is the in-transaction half). S1 does one pre-attested
  Hand over on an **existing** booking — it never creates one — requires one active move a person confirms
  (`canonical-model/src/linked-step.ts:243-251`), page channel only (`linked-step-runner.ts:40`), and refuses a move
  that needs approval (`linked-step.ts:230-233`).
- **Dated versions in a member.** `addRatePlanVersion` (`patch.ts:502-506`).
- **Company civil days.** `north_star_internal.module_civil_days` (`0113_company_civil_days.sql:3`): DST-correct,
  but civil midnight at the calendar in force at **one** instant (`0113:6-10`), granted only to
  `north_star_module_runtime` (`0113:14`). It is not the diary's day rule (Hold resolves `date` in
  `platform.inventory_tenant_calendars` with its `business_day_boundary`, `0126:187-189`, `0053:69-70`, `0073:9-13`)
  nor the time clock's (`work_day` uses the business-day boundary, `0133:310-312`). `time_apply` refuses every
  overlap mode but `refuse` (`0133:246`): overlapping entries cannot exist on main yet.
- **Dispatch calendar.** `calendarResourceRows` (`packages/canonical-model/src/schemas.ts:2609`) over one or more
  Booking slot sources (X17 S4A/S4B1, integrated).

## 3. The shape in one table

| Ask | Block | New or reused |
| --- | --- | --- |
| Shift patterns | `declareShiftPattern` (release member, revision-hashed) | new member, release config only |
| A worker's schedule + exceptions | `addWorkSchedule` on any worker-like record type; runtime rows written by `schedule_apply` | new member, new tables (M1) |
| Breaks | `setBreakRules` (tenant-wide, sibling of `setTimeClockRules`); deduction is a **derived day line** | new member, read only (M3); freeze rides TIME-CLOCK slice 5 |
| Time off | an ordinary Customize record type + lifecycle + `declareBookingSlot` (owner = the request, resource = the worker type, role "Time off") + `requireApproval` + new `addBookingOnMove` | reuse four members, one new member (M2) |
| Dispatch refuses / warns | approved time off **refuses** through the diary exclusion; pending time off and off-shift **warn** | reuse the exclusion; new read for shading and review lines |

**Why not `declareResourceBlock` for time off (cite).** A resource block is a predicate on the resource's **own
stored enum**, evaluated at the decision instant with no interval (`0090:1-42`; `booking-binding-schema.ts:34-40`).
Time off is a **dated interval on a separate record**: "Bea is on leave" as a status would refuse next month's job
today and admit tomorrow's job the day before the leave. It also lets a status edit commit beside a live claim and
leave a conflict to read later (`0090:918-925`, UNIT-DOWN §2). A booking on Bea's diary is exactly a dated,
exclusive, race-safe "not available": the gist exclusion (`0088:80-82`) refuses an overlapping hold from **every**
channel under the diary locks Booking already takes. It is **not** zero new SQL: the move-only `book` / `moveCancel`
commands (A1, A4, §5 M2) are a Critical change to `booking_apply`. `declareResourceBlock`
stays the right tool for an undated status such as "Inactive" or "Left the company".

## 4. Member shapes

### 4.1 `declareShiftPattern` (release config)

```ts
const wall = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/); // local wall time
export const ShiftPatternPatch = z.strictObject({
  kind: z.literal('declareShiftPattern'),
  patternId: id, // ns:shift_pattern.<own>; permanent
  revision: id, // ns:revision.sp_<sha256(['shift.pattern/v1', patternId, choices])>
  choices: z.strictObject({
    label: z.string().trim().min(1).max(60), // "4x10 Mon–Thu"
    cycleDays: z.int().min(1).max(56), // 7 weekly; 14 two-week rotation; 8 for 4-on/4-off
    shifts: z.array(z.strictObject({
      day: z.int().min(1).max(56), // day of the cycle, <= cycleDays
      start: wall, end: wall, // end <= start means it ends the next civil day
      label: z.string().trim().max(40).optional(), // "Night"
      unpaidBreakMinutes: z.int().min(0).max(120), // planned; paid rests are not modelled
    })).min(1).max(112),
  }).nullable(), // null retires the pattern for new schedules; existing schedules keep their frozen copy
});
```

Compile refuses: a `day` above `cycleDays`; two shifts of one pattern that overlap in wall time on the same or the
next day, **including the wrap from the last cycle day to day 1** ("Day 3 Night overlaps Day 4 Day."; "Day 14 Night
overlaps Day 1 Day.") (A9); a shift shorter than 15 minutes or longer than 24 hours; an unpaid
break at least as long as its shift. Preview: "4x10 Mon–Thu: Monday to Thursday 06:00–16:30, 30 minutes unpaid
(10.00 paid hours a day, 40.00 a week)." Drafter `{label, cycleDays, shifts}`; guidance: "A repeating work pattern:
which days of a cycle have which shifts, in local time, and the planned unpaid break. Weekly patterns use 7 days."
Eval SH01 "Techs work four tens Mon–Thu 6 to 4:30 with a half hour unpaid lunch" → one pattern, four shifts. SH02
"Yard crews rotate a week of days 7–3:30 and a week of nights 10pm–6:30am" → `cycleDays: 14`. SH03 "Drivers work
4 on, 4 off, 12-hour days" → `cycleDays: 8`, days 1–4.

### 4.2 `addWorkSchedule` (on a worker-like record type)

```ts
export const WorkSchedulePatch = z.strictObject({
  kind: z.literal('addWorkSchedule'),
  entityId: id, // a record type that is an X6 link target or a declared bookable resource
  blockId: id, // ns:schedule.<own>; permanent
  revision: id, // ns:revision.ws_<sha256(['work.schedule/v1', blockId, choices])>
  choices: z.strictObject({
    label: z.string().min(1).max(40), // "Shifts"
    operationIds: z.strictObject({ setSchedule: id, endSchedule: id, addException: id, voidException: id }),
    taskIds: z.strictObject({ setSchedule: id, addException: id, voidException: id }),
    shifts: z.strictObject({ queryId: id, readPermission: id }), // the worker page's Shifts list and "My shifts"
    permissions: z.strictObject({ manage: id }),
  }),
});
```

"Worker-like" is defined by the catalog, not by a name: the type is the first-party worker Party target (X6), or a
Customize type declared bookable (`BOOKING-SLOT.md` §3.6 plain path). Apply mints the operations (capability
`northstar.schedule:capability.work`, binding `schedule.work/v1`), the Tasks on the worker page, the Shifts list,
and permissions under the `custom_` stem; publishing grants nothing (BOOKING-SLOT rule). Refusals: "Shifts need a
worker or a bookable record type." "Technician already has shifts." **One schedule per worker, tenant-wide** (A10,
door D4): the person is tenant-wide and so is the diary. A company-owned worker's schedule is managed with `manage`
held in the worker's company; a shared worker's (no company) only with `manage` held tenant-wide, the rule `0050:243`
already applies to booking a shared worker. A refusal that meets another company's schedule is anonymous: "Bea Kovač
already has a schedule in that period." — never its pattern, label or company. Preview: "Adds to the Technician page: Set
schedule, Add shift change and a Shifts list. Leads with Manage shifts can set them; each person sees their own
under My shifts."

### 4.3 `setBreakRules` (tenant-wide, always declared once the first is published)

```ts
export const BreakRulesPatch = z.strictObject({
  kind: z.literal('setBreakRules'),
  revision: id, // ns:revision.br_<sha256(['time.breaks/v1', choices])>
  choices: z.strictObject({
    mode: z.enum(['none', 'clockOut', 'autoDeduct']),
    rules: z.array(z.strictObject({
      afterWorkedMinutes: z.int().min(60).max(960), // "after 6 hours"
      unpaidMinutes: z.int().min(5).max(120), // "30 minutes"
    })).max(3), // ascending; "after 10 h another 30 min"
    takenGapMinutes: z.int().min(5).max(120), // a gap between clocked time this long counts as a break taken
  }),
});
```

Tenant-wide for the reason `setTimeClockRules` is (`TIME-CLOCK.md` §5.2: the person is tenant-wide). Superseded in
order; one active. Preview per mode: `clockOut` "Unpaid breaks are the time people are clocked out. A day over 6
hours with less than 30 minutes clocked out is marked Short break. Nothing is deducted." `autoDeduct` "A day over 6
hours has 30 minutes unpaid deducted, less any break already clocked out. The deduction is shown as its own line."
Drafter BR01 "Lunch is unpaid and auto-deducted after 6 hours" → `autoDeduct`. BR02 "People clock out for lunch" →
`clockOut`.

### 4.4 `addBookingOnMove` (time off; generic "a move books this record's own role")

```ts
const addBookingOnMove = z.strictObject({
  kind: z.literal('addBookingOnMove'),
  entity: canonicalId, // the booking owner (e.g. Time off request); company-owned, Customize-built
  slotId: canonicalId, // a declared booking slot whose owner is `entity`; becomes move-only (A1)
  resourceField: canonicalId, // a stored single link on `entity` to the slot's resource type
  from: canonicalId, to: canonicalId, // two date-time fields on `entity`
  wholeDaysField: canonicalId.nullable(), // a yes/no field: yes expands from/to by the whole-day rule (A3, door D1)
  bookOn: label, // the lifecycle action that books (Approve)
  cancelOn: z.array(label).min(1).max(4), // actions that cancel the booking (Cancel, Withdraw)
  remove: z.literal(true).optional(),
});
```

Nothing here is time-off specific: the same member books "a training day on a fitter" or "a maintenance window on a
truck when its Inspection is Scheduled" (unless a billing plan reads that slot, below).

**Move-only slot (A1, door D3).** A slot named by `addBookingOnMove` is move-only for good. Its binding carries
`moveOnly: true`; it gets **no Tasks** and its Hold / Confirm / Cancel / Change hours operations are refused on every
channel (page, assistant, API, workflow, desk move) except from the move step. The refusal sits **in the writer**:
`booking_apply` reads `moveOnly` from the pinned binding and answers `booking.moveOnly` ("This booking is made and
cancelled only by its record's actions.") for any command that is not the move step's `book` / `moveCancel`.
Compile refuses `addBookingOnMove` on a slot that already has Tasks and `addBookingSlotTasks` on a move-booked slot.
Control C13.

**One atomic book command (A4).** A Hold then Confirm in one move cannot run "with the move's attested grant": the
Confirm grant must match bytes that contain the bookingId the Hold generates (`0050:43`, `0126:94-108`), and SQL
cannot attest (`0053:32`). So M2 adds to `booking_apply` two commands admitted **only** on a `moveOnly` slot and only
on channel `move`: `book` (hold and confirm in one statement, `fulfilment: scheduled`) and `moveCancel`. Their input
contains no generated value — owner record key, owner revision after the move's own update (`0126:110-112`),
resource key, interval — so the move runner attests the single grant **before** the transaction, as the by-hand
executor (`booking-capability-executor.ts:489-504`) and LINKED-STEP (`linked-step-runner.ts:425`) do. A grant left by a
rolled-back move names an owner revision that never committed; it cannot match any later command and expires
unused. Section 3's "zero new SQL" claim is withdrawn: M2 is a Critical writer change. Control C14.

**The move's own rules (A5).** `bookOn` and `cancelOn` moves are `humanRequired`, page channel only in slice 3 (as
`linked-step-runner.ts:40`). The review shows and carries the record revision, the person and the resolved
interval; the step re-derives all three in the transaction and refuses `bookingOnMove.reviewChanged` ("This time off
changed while you were reviewing it. Review it again.") on any difference.

**Every way out of a booked state cancels (A6, door D6).** The *booked state* is the target state of `bookOn`.
Compile refuses a lifecycle transition out of a booked state whose action is not in `cancelOn` ("Reopen leaves
Approved but does not cancel the time off. Add it to the cancel actions."). The field lock is keyed on the record's
**state**, not on a live booking: while the record is in a booked state Person, From, To and Whole days refuse
`bookingOnMove.fieldsLocked`, even after the booking was completed at its end. A `cancelOn` move over a booking the
writer has already completed (`0059:385-405`) or cancelled succeeds **without a booking step**; the record leaves the
booked state and its time-off hours become 0 (what was clocked stands). `remove: true` is refused while any owner
record is in a booked state ("Cancel the approved time off first.").

**Create-time rules (A7).** The writer's `book` runs every SQL check (`0126:75-84` company and permission, class
check `0126:143-159`, resource blocks and outages `0131:114-127`, start guard `0137`) but not the executor's
TypeScript `refuseSecondPossession`. Compile therefore refuses `addBookingOnMove` on a slot that any billing plan
reads ("Rental bills from this slot; it cannot be booked by an action."). Control C22.

Other compile refusals (each one sentence with the affected ID): the owner is not company-owned or not
Customize-built; `resourceField` does not target the slot's resource type ("The Person field must link to Technician,
the type the Time off role books."); `bookOn`/`cancelOn` not actions of the owner's lifecycle; `bookOn` reachable
again after a `cancelOn` without passing a non-booked state (`booking_live_owner_slot` already forbids a second live
booking per role — which is exactly what would let a by-hand Hold block Approve without A1, F9); a second member on
the same slot.

## 5. Storage

No change to `platform.booking_commitments`' columns, its exclusion, or `time_entry_revisions`; M2 changes the
`booking_apply` writer (A1, A4). Three migrations, provisional
numbers renumbered at integration (`scripts/renumber-migrations.mjs`); all Critical (`db/migrations/**`).

**M1 `NNNN_work_schedules.sql` (slice 1).**
- `platform.work_schedule_revisions`: append-only (tenant, environment, schedule_id, revision, block_id,
  worker_entity_id, worker_record_id, company_id — the calendar company, `effective_from date`, `effective_to date
  NULL`, pattern_id, pattern_revision, `pattern jsonb` — the **frozen** pattern choices, `cycle_start date`, state
  `active|ended`, actor_principal_id, recorded_at, reason, release_id, request_key, invocation_id). Immutable
  trigger as `0133:98`.
- `platform.work_schedule_heads` with `EXCLUDE USING gist (tenant_id WITH =, environment_id WITH =,
  worker_entity_id WITH =, worker_record_id WITH =, daterange(effective_from, effective_to, '[)') WITH &&)` — each
  column with its own `=` (a row value has no gist operator class, A9) and **no state predicate**: one pattern per
  worker per date, ever. Ending a schedule sets `effective_to`; the ended row keeps its dates, stays in the exclusion
  and still counts for its past dates (A9). No `company_id` in the key: one schedule per worker tenant-wide (A10).
- `platform.work_schedule_exceptions`: append-only (worker, `civil_date`, kind `extra|off|replace`, start/end wall,
  unpaid break, reason, actor, `voids` revision). An `off` exception removes a shift with no pay meaning (swap,
  closure); it is not time off.
- `north_star_internal.schedule_apply(r, fence, action, key, input, actor)`: SECURITY DEFINER, READ COMMITTED,
  `SET timezone='UTC'`, `HUMAN` actors only, closed input keys, receipt replay, minted `manage` permission checked
  in `company_id` — the `time_apply` pattern (`0133:201`, `TIME-CLOCK.md` §8).
- Reads: `platform.schedule_windows(worker_keys, horizon)` → on-shift intervals per worker (pattern ∪ extra −
  off), bounded like X17 (31 civil days, 20 resources), **merged and non-overlapping** per worker: a night that
  runs into the next schedule's first shift, an `extra` over a pattern shift and two exceptions on one day count
  their overlap once (A9, control C18); `platform.schedule_for_record(...)` for the Shifts list and My shifts. RLS
  forced, no direct grants; execute granted to `north_star_runtime` only.
- **Authorization of the definer reads (A11).** Both reads take tenant and environment from the trusted session
  settings, never from arguments. `schedule_for_record` requires the caller's `readPermission` on the worker type in
  the schedule's company (tenant-wide for a shared worker) and otherwise returns no row. `schedule_windows` returns
  labels and exception reasons only to such a reader; to any other caller of the tenant (another company's
  dispatcher) it returns **bare intervals** — no label, no reason, no pattern. Control C8 covers both.

**M2 `NNNN_booking_on_move.sql` (slice 3; Critical writer change).** No new table. `booking_apply` gains
`moveOnly` enforcement and the `book` / `moveCancel` commands (§4.4, A1, A4), each attested before the transaction
on bytes free of generated values. A definer `north_star_internal.booking_on_move_interval(...)`, owned by the
migration owner and executable by `north_star_runtime`, resolves the interval (A3): it reads the request company's
calendar zone from the same calendar rows the diary uses and **always sends kind `time` with both offsets computed
from instants**, or kind `now` for a start already passed (A2); it never sends `date` and never builds a local
midnight without an offset. It does not use `module_civil_days` (F5).

**M3 `NNNN_time_day_breaks.sql` (slice 5).** Read only: `platform.time_day_summary(principal|record, days)` →
per person and `work_day`: worked (union of intervals), breaks taken, rule required, deducted, paid, scheduled,
outside-shift. Slice 6 adds the append-only `platform.time_day_breaks` that TIME-CLOCK slice 5's approval writes.

## 6. Schedules: time zone, DST, exceptions

- **Zone.** A schedule names one company (the worker's, or the tenant default for a shared worker); its calendar
  zone resolves wall times. M1 reads the zone from the calendar rows the time clock and the work log already read
  (`north_star_internal.business_calendar_at`, the company's version or the tenant default), resolved per civil day
  of the window; it does not use `module_civil_days` (one version per call, module role only, F5).
- **DST.** A wall start or end that does not exist (spring forward, 02:30) resolves to the first instant after the
  gap (03:00). An ambiguous one (fall back, 01:30) takes the **earlier** offset. Length always comes from instants:
  a 22:00–06:00 night is 9 h on the fall-back night and 7 h on the spring-forward night (door 2).
- **Cycle.** Day 1 is `cycle_start`; a weekly pattern's `cycle_start` must be a Monday (`schedule.cycleStartInvalid`).
- **Frozen pattern.** The assignment stores the pattern's choices; a later pattern revision changes nothing for an
  existing schedule until a lead sets it again from a date (door 4, Q4).
- **Exceptions** are dated to the civil day the shift starts on; `replace` changes that day's hours; voiding is a
  revision with reason.
- **Overtime is out of scope.** No daily or weekly overtime classification. Slice 6's export gives per person and day
  worked, deducted, paid, scheduled, outside-shift and time-off hours; payroll classifies (Q6).

## 7. Breaks: deduct, show, never rewrite

Computed per person and `work_day`, only from closed entries:

1. **Worked W** = length of the **union** of the person's entry intervals that day, not the sum of `seconds` (once
   `overlap: 'allow'` ships two overlapping jobs are not double pay; per-entry `seconds` stay the job-cost basis).
   Main has no `allow` today (`time_apply` refuses it, `0133:246`, F6).
2. **Required R** = sum over rules with `afterWorkedMinutes` ≤ W of `min(unpaidMinutes, W − afterWorkedMinutes)`:
   the deduction is **capped** so one more minute worked never pays less (A13a; 5:59 pays 5:59, 6:00 pays 6:00, 6:30
   pays 6:00). Door D7 lets the owner choose the uncapped cliff instead; the recommendation is the cap.
3. **Taken T** = sum of gaps between union intervals of at least `takenGapMinutes`, inside the day's span.
4. `clockOut`: deducted 0; if T < R the day is marked "Short break: 15 of 30 min taken". `autoDeduct`: deducted =
   max(0, R − T) — a break already clocked out is never deducted twice (control C2). `none`: nothing.
5. **Paid** = W − deducted.

**Day key (A13b).** The day line groups by the person's `work_day` as computed by the tenant default calendar and
its business-day boundary, not per entry's company calendar: one shift worked for two companies stays one day. While
company calendar overrides are unreachable on main the two agree; the slice that admits overrides must keep this key.

Display, everywhere hours are totalled (My time, the record's Time list day footer, the approval list):
"Worked 8:42 · Unpaid break (after 6 h) −0:30 · Paid 8:12". The deducted line names its rule. Before approval it
reads "Not approved: may change". **No revision of a time entry is ever written by a break rule** (control C1). At
approval (TIME-CLOCK slice 5) the deduction is frozen per person-day with the rule revision and allocated to the
entry containing the threshold instant (Q7), which shows "−0:30 unpaid break" on that row of that record's list.

## 8. Time off: a record type the owner builds

The owner (form or drafter) builds, in one ordered change set: `addRecordType` **Time off** (company-owned) with
Person (link to the worker type), From, To (date-time), Whole days (yes/no), Type (choice: Vacation, Sick, Unpaid,
...), Note; `declareLifecycle` Requested → Approved | Declined; Requested|Approved → Cancelled;
`declareBookingSlot` owner Time off, resource the worker type, role **Time off**; `addBookingOnMove` book on
Approve, cancel on Cancel; `requireApproval` on Approve with `requesterMayDecide: false` (slice 4); `saveListView`
"My time off" with the X6 W5 linked-record operand. Drafter TO01 "Let techs request vacation and sick days; a lead
approves; approved time off blocks dispatch." → that change set, previewed as six lines.

- **Person defaults to the viewer's linked worker** (W5 sibling operand); a lead may choose another person (Q3).
- **Approve** books the interval on the person's diary in the move's transaction with the move-only `book` command.
  A conflict refuses the move and leaves the record Requested, with no booking and no receipt (control C5).
- **Cancel** (or Cancel from Approved) cancels that booking in the same transaction with `moveCancel` (control C6);
  over a booking already completed at its end it succeeds with no booking step (A6).
- **Changing Person, From, To or Whole days while the record is in a booked state refuses**
  `bookingOnMove.fieldsLocked`: "This time off is approved. Cancel it and request the new dates." The lock is keyed
  on the state, so it holds after the time off has ended (A6, control C7, C20).
- **Whole days (A3, door D1).** A whole day is the civil day 00:00–24:00 in the request company's calendar zone,
  **extended to cover every scheduled shift that starts on that day** (Bea's Thursday 22:00–06:30 night is inside
  her "Thursday" off). Bounds are computed from instants (a day that skips midnight starts at the first instant of
  the day) and sent as kind `time` with offsets. The record's hours and the diary use the same resolved interval.
- **Started or past time off (A2, door D2; replaces the 31-day backdate).** The writer refuses a Hold that has
  ended or a `time` start before now (`0053:80-86`); `maxBackdateDays` does not apply to Holds (F1). Decision (i):
  the diary books **only from the approval instant on** (kind `now` for the start when it has passed), and books
  nothing when the whole interval has passed; Approve still succeeds and the record keeps its full From/To, which
  stays the source for time-off hours. "Ivo is off sick today 06:00–16:30", approved at 08:00, blocks the diary
  08:00–16:30. The writer is unchanged for this; dispatching into the past has no value. Control C21.
- **Hours.** The request shows its scheduled hours: the intersection of the interval with the person's merged
  on-shift windows, minus planned unpaid breaks **in proportion to the part of each shift covered** (A14: Friday
  13:00–17:00 against a 06:00–16:30 shift with 30 min unpaid covers 3.5 of 10.5 hours, so 3.5 − 0.5 × 3.5/10.5 =
  3.33 hours). "Vacation Tue 15 – Thu 17 Dec: 30.00 scheduled hours." The diary blocks the whole interval, weekend
  included; only scheduled hours count as time-off hours (Q10).
- **When hours freeze (A14, door D5).** Time-off hours are computed at the approval instant from the schedules then
  in force and stored on the approval receipt; later exceptions or re-set schedules do not change them. A lead who
  wants new hours cancels and re-approves.
- **Privacy.** Type and Note are fields of the Time off record under its read permission. On the diary, readers of
  booking detail see the role label "Time off"; others, and every other company, see anonymous **Busy** (X17).
- **Balances and accrual** are out of scope.

## 9. Dispatch calendar and booking hold: refuse or warn

| Situation | Hold / Book result | Desk shows |
| --- | --- | --- |
| Approved time off overlaps | **Refuse** (diary exclusion, every channel, race-safe) | bar "Time off" or Busy |
| Time off waiting for approval | **Warn**, hold succeeds | dashed bar "Time off requested" (readers of the request) |
| Outside the person's shift | **Warn**, hold succeeds | off-shift hours shaded; the bar marked "Outside shift" |
| No schedule declared | nothing | no shading |

Recommendation: **refuse only what a person approved; warn for plans.** Call-outs and overtime outside shift are
ordinary in repair and rental, and a pending request is not yet a decision. A refusal for off-shift would push
dispatchers to edit schedules to get work done (Q1, Q2).

Sentences:
- Refused hold (read in the actor's grants from the blocking commitment's role, generic for any role): "Bea Kovač is
  booked for Time off from Tue 15 Dec 00:00 to Fri 18 Dec 00:00. Choose someone else or other hours." Without
  booking-detail grant: "Bea Kovač is not available then." Implemented in the gateway when `booking_apply` answers
  `booking.noLongerAvailable` (`0126:242`), by one authorized read; the writer is unchanged.
- Refused approval, one sentence per code the `book` step can receive (A15):
  - `booking.noLongerAvailable` / `booking.slotOccupied`: "Bea Kovač is booked on R-204 (Technician) on Wed 16 Dec
    08:30–10:30. Move that booking first, then approve." Unreadable job: "Bea Kovač has other bookings in that time
    that you cannot see."
  - class check (an unnamed promise her time off would short): "Bea Kovač is needed for 3 Technician places promised
    on Wed 16 Dec. Move one of those bookings first, then approve."
  - `booking.resourceBlocked`: "Bea Kovač is marked Inactive and cannot be booked."
  - `booking.unitOutage`: "Bea Kovač is recorded as unavailable then."
  - `booking.endpointUnavailable`: "Bea Kovač cannot be booked from this company."
  - any other code: the named generic "Bea Kovač cannot be booked for this time off. Nothing was approved."
- Review warnings: "Bea Kovač is off shift on Sat 12 Dec (works Mon–Thu 06:00–16:30)." "Bea Kovač has asked for time
  off that covers this time. It is waiting for approval."

Warnings are computed at read time from `schedule_windows` and the pending requests; nothing is stored on the
booking, so a hold made by any channel shows the same mark on the desk. **Every channel sees them (A12):** the
warnings are returned in the Hold result on page, assistant, API and kit set, and shown again on the Confirm review.
Hold has confirmation `none` (`booking-slot.ts:981`), so a non-page hold can still commit unseen; the safety net for
a pending request is that its later approval is **refused** over the held job. The pending-request warning names
the request only to a caller with read permission on it; others read "Bea Kovač may be unavailable then." (A11).
Control C19.

## 10. Refusal codes (registered with one sentence each)

`schedule.inputRefused`, `schedule.humanOnly`, `schedule.requestKeyConflict`, `schedule.overlapsExisting` ("Bea
Kovač already has a schedule in that period. End it first or start this one after it." — anonymous across
companies, A10),
`schedule.patternRetired` ("4x10 Mon–Thu is no longer offered. Choose another pattern."),
`schedule.cycleStartInvalid` ("A weekly pattern starts on a Monday."), `schedule.notWorker` ("Ana Ruiz is a
customer, not a worker."), `schedule.exceptionChanged`, `bookingOnMove.resourceEmpty` ("Choose who the time off is
for before approving."), `bookingOnMove.intervalInvalid` ("The time off ends before it starts."),
`bookingOnMove.fieldsLocked`, `bookingOnMove.reviewChanged` (A5), `booking.moveOnly` (A1), and the approval
sentences of §9 (A15). `bookingOnMove.backdatedTooFar` is withdrawn with the 31-day backdate (A2).

## 11. Critical paths

`db/migrations/**` (M1, M2 — a `booking_apply` change — and M3); RLS and grants in them; the move executor's
booking step (LINKED-STEP's runner area, `linked-step-runner.ts`) because a missed step leaves an approval without a
booking; in slice 4 the worklist decision path for a move (`serving-gateways.ts:478-485`, `0119:240-284`), which
today only records the decision (F4). Not touched: the `booking_commitments` table, the posting kernel,
`time_entry_revisions`.

**Slice 4 must run the move (A8).** For a move whose action carries `addBookingOnMove`, the worklist decision, the
move and the booking commit **together, as the decider**, in one transaction: the decider's permissions run the
`book` step, never the requester's. A diary conflict leaves the request **undecided** (no APPROVED row) and shows the
decider the §9 refusal sentence. Control C17.

## 12. Tests and expected-red controls (silent-harm claims only)

| ID | Claim | Expected-red mutation → failing observation |
| --- | --- | --- |
| C1 | Break rules never rewrite entries | Day summary writes a correction revision → byte-equality of `time_entry_revisions` before/after fails |
| C2 | No double deduction | Deduct R instead of max(0, R−T) on a day with a 45-min clocked gap → paid 30 min short |
| C3 | Union, not sum | Sum `seconds` under `allow` with two overlapping 4 h entries → worked 8 h, assertion 4 h fails. **Owed when `overlap: 'allow'` ships** (`0133:246` refuses it today, A13c); slice 5 marks it owed in its record |
| C4 | Approved time off blocks every channel | Approve moves state but skips the step → web Hold, kit set Hold and assistant Hold succeed; a class-place assignment naming Bea, an unnamed class promise her time off would short, Change hours or a desk move onto the time off, and a swap to Bea all succeed; two-session race test: exactly one of approve/hold wins |
| C5 | Approve is atomic | Run the step after the move commits → record Approved with no booking |
| C6 | Cancel frees the diary | Skip cancel step → a new Hold on those hours is refused |
| C7 | Booked fields locked | Remove the guard → record dates and diary interval disagree; asserted both ways (record fields unchanged, booking interval unchanged) |
| C8 | No cross-company detail | Bypass booking-detail authorization in the window projection, or the read check in `schedule_windows` / `schedule_for_record` / the pending-request sentence → payload of company B contains "Time off", "Sick", a shift label, an exception reason or "has asked for time off" (A11) |
| C9 | One schedule per date | Drop the heads exclusion → two schedules, double scheduled hours; a new schedule over an **ended** one is refused (A9) |
| C10 | DST from instants | Length from wall times → fall-back night 8 h, assertion 9 h fails |
| C11 | Frozen pattern | Resolve the pattern from the current release → past scheduled hours change after a pattern edit |
| C12 | Requester never approves own (slice 4) | `requesterMayDecide: true` compiled → Bea approves her own request |
| C13 | Move-booked slot is move-only (A1) | Remove the `moveOnly` refusal → by-hand Cancel on an Approved request leaves it Approved and a dispatch Hold succeeds; by-hand Hold+Confirm books an unapproved request |
| C14 | Book is atomic (A4) | Step holds but does not confirm → after `holdSeconds` a dispatch Hold succeeds while the record is Approved |
| C15 | Whole-day rule (A3) | Send whole days as `date` under a 06:00 business day → diary interval differs from the record's day bounds |
| C16 | No offset-less midnight (A3) | Send a local midnight without an offset on a day that skips midnight → approval refused or the wrong instant booked |
| C17 | Decision runs the move (A8, slice 4) | Decision commits without the move → approval APPROVED, record Requested, no booking, dispatch Hold succeeds |
| C18 | Merged windows (A9, slice 1) | Return unmerged windows → scheduled hours across a schedule change or an extra shift are counted twice |
| C19 | Warnings on every channel (A12, slice 2) | Drop warnings from the non-page Hold result → an off-shift hold by the assistant returns no warning |
| C20 | Every way out cancels; lock on state (A6) | Add a transition out of Approved not in `cancelOn` → record not Approved, diary still blocked; key the lock on a live booking → after the time off ends, To extends on an Approved record with no booking |
| C21 | Started time off (A2) | Approve after the start with the start sent as `time` → refused; or a wrong interval → the diary does not hold exactly [approval instant, To) |
| C22 | No bypass of create-time rules (A7) | Admit `addBookingOnMove` on a billed slot → a second booking on a record that already has use |

Plus tests: pending request warns and holds; off-shift warns; whole-day bounds at a DST day and a non-midnight
business day; exception void; unlinked viewer sees zero rows in My shifts with the W5 disclosure; drafter evals
SH01–SH03, BR01–BR02, TO01; five unrelated business definitions per X17 slice-1 practice.

## 13. Slices (smallest first; each ends in a test under ten minutes)

1. **Patterns and schedules** — `declareShiftPattern`, `addWorkSchedule`, M1 (A9-A11 apply), Shifts list, My shifts. *Test it
   yourself:* in Customize add "4x10" by the form and "two-week days/nights" by the drafter; add Shifts to
   Technician; set Bea on 4x10 from Monday; add an extra Friday shift; sign in as Bea at 390 px and open My shifts;
   try a second overlapping schedule and read the refusal.
2. **The desk knows shifts** — shading in `calendarResourceRows`, review warnings on Hold. No writer change.
   *Test:* open Wednesday's desk, see Bea's off hours shaded; hold Bea on Saturday, read the warning, hold succeeds,
   bar marked Outside shift.
3. **Time off books the diary** — `addBookingOnMove`, M2 (`book`/`moveCancel`, move-only), started-time-off rule,
   whole-day rule, fields lock, refusal sentences (A1-A7, A14, A15). Uses a
   permission-guarded Approve. *Test:* Bea requests Tue–Thu vacation; the desk warns on a Wednesday hold; a lead
   approves; Wednesday hold now refused with the sentence; Cancel; the hold succeeds; approve over a held job and
   read the refusal naming R-204.
4. **Approval** — `requireApproval` on Approve, lifting `linked-step.ts:230-233`'s equivalent for
   `addBookingOnMove` only; the worklist decision runs the move and the step as the decider (A8). *Test:* Bea cannot approve her own request; the
   lead decides from the worklist; the diary shows Time off.
5. **Breaks shown** — `setBreakRules`, M3 read, day lines. *Test:* set auto-deduct after 6 h; clock Bea 08:00–15:00
   on one job; My time shows "Unpaid break −0:30, Paid 6:30"; the entry still reads 7:00; switch to clock-out mode
   and see "Short break".
6. **Freeze and export** (after TIME-CLOCK slice 5) — deduction frozen at approval, allocated row line, hours export
   with time-off hours. *Test:* approve Bea's week; export; check paid, deducted, vacation hours per day.

Order: 1 → 2; 3 after 1 (hours) and independent of 2; 4 after 3; 5 after TIME-CLOCK-1 only; 6 after TIME-CLOCK
slice 5 and 5. Slices 2 and X17 composition work serialize (shared surface schema floor); slice 3/4 serialize with
any LINKED-STEP slice (shared move executor).

## 14. One-way doors (STOP (a); each with a recommendation)

1. **Time off is a booking on the worker's shared diary**: an approval in company A blocks dispatch in B. Recommend yes.
2. **DST rule** for pattern wall times (first instant after a gap; earlier offset when ambiguous; length from
   instants). Recommend as stated.
3. **Paid time** per person-day = union worked − max(0, R − T), dated by `work_day`. Recommend as stated.
4. **A schedule freezes its pattern**; pattern edits are not retroactive. Recommend yes.
5. **Deduction allocation to a job entry** (affects job cost and labour invoicing). Recommend the entry containing
   the threshold instant.
6. **Time-off hours = scheduled hours inside the interval.** Recommend yes; a day with no shift counts 0.

Added by the design read (§17):

- D1. **What a whole day is** (A3): civil day in the request company's zone, extended to the shifts that start on
  it, sent as instants. Changes every stored time-off interval. Recommend as stated.
- D2. **The past part of time off is not on the diary** (A2, decision i) rather than a writer that admits past
  starts. Recommend (i).
- D3. **Move-booked slots are move-only for good** (A1). Changes what a declared slot means. Recommend yes.
- D4. **One schedule per worker tenant-wide**, managed in the worker's company or tenant-wide for a shared worker
  (A10). Recommend yes.
- D5. **Time-off hours freeze at the approval instant** (A14). Feeds payroll. Recommend yes.
- D6. **An ended time off** (A6): lock and Cancel keyed on the record state; Cancel over a completed booking makes
  its hours 0. Recommend as stated.
- D7. **Door 3's threshold cliff** (A13a): recommend the capped deduction; the uncapped rule is the owner's choice.
- D8. **`patternId`, `blockId` and `slotId` are permanent** ids (§4). Recommend yes.

## 15. Owner questions (nothing waits; recommendation first)

- Q1 Off-shift hold: refuse or warn? **Warn.** Refuse is not offered in v1.
- Q2 Pending time off: block or warn? **Warn.** Only approval refuses.
- Q3 Who may request for whom? **Default the viewer's own worker; anyone with create permission may choose another;
  approval decides.**
- Q4 Does a pattern edit move everyone on it? **No; a lead sets each schedule again from a date** (a bulk "move all
  on this pattern" Task can follow).
- Q5 Company holidays? **v1: `off` exceptions per worker; a holiday calendar is a later block.**
- Q6 Overtime? **Out of scope; the export gives daily totals and payroll classifies.**
- Q7 Where does the deducted break hit job cost? **The entry containing the threshold instant.**
- Q8 Paid rest breaks in clock-out mode? **Do not clock out for them; no "paid gap" setting in v1.**
- Q9 Backdating time off? **The record keeps its past dates for hours; the diary books only from the approval
  instant on (A2, D2).** The 31-day backdate is withdrawn.
- Q10 Weekend inside a vacation week? **Blocked on the diary, 0 hours counted.**
- Q11 Can company B see that a shared worker is off shift? **Yes, as anonymous shading; never the pattern or reason.**

## 16. Not verified (cloud lane)

- ~~Whether hold+confirm in one transaction is admitted~~ — settled by the read: it is not (A4); M2 adds `book`.
- Who performs an approved move after the worklist decision today; slice 4 replaces it per A8 regardless.
- Whether company calendar overrides are reachable on main (A3, A13b); the day key of §7 holds either way.
- The class check's own code (`booking_class_check`) and refusal code (A15); slice 3 reads it and maps it.
- Whether a company-scoped lead passes the resource read check on a shared worker (`0050:243` admits only
  tenant-wide memberships); this applies to every booking of a shared worker today, not only time off.
- Whether an existing declaration can lock fields while a state holds; if none, slice 3's guard sits in the
  record writer path and is named there.
- Whether `calendarResourceRows` can draw a background (non-booking) band; slice 2 may need a composition key and a
  surface floor raise.
- Whether the first-party Party worker page is a Customize-built record page that can carry `addWorkSchedule`'s
  Tasks; if not, slice 1 uses a Customize Technician type and the Party path follows.

## 17. Design read amendments (2026-12-10) — where each is folded

Read: `docs/execution/reviews/SHIFTS-design-read.md`, verdict BUILD WITH AMENDMENTS, accepted by the orchestrator.
Ordering: A9-A11 before slice-1 code; A1-A7 before slice-3 code; A8 before slice-4 code; A12 before slice 2; A13
before slice 5; A14-A15 before slice 3.

| # | Amendment | Folded in |
| --- | --- | --- |
| A1 | Move-booked slot is move-only; refusal in `booking_apply` | §4.4, §5 M2, C13, D3 |
| A2 | Started time off books from the approval instant (decision i) | §2, §8, Q9, C21, D2 |
| A3 | Whole-day rule, instants with offsets, calendar reader | §5 M2, §6, §8, C15, C16, D1 |
| A4 | Atomic `book` command attested pre-transaction | §4.4, §5 M2, C14 |
| A5 | Move rules: humanRequired, page-only, re-checked review | §4.4, §10 |
| A6 | Every way out cancels; lock keyed on state; ended time off | §4.4, §8, C20, D6 |
| A7 | No `addBookingOnMove` on a billed slot | §4.4, C22 |
| A8 | Worklist decision runs move and booking as the decider | §11, slice 4, C17 |
| A9 | Merged windows; wrap check; valid exclusion; ended rows kept | §4.1, §5 M1, C9, C18 |
| A10 | One schedule per worker tenant-wide; anonymous refusal | §4.2, §5 M1, §10, D4 |
| A11 | Definer reads authorized; bare intervals across companies | §5 M1, §9, C8 |
| A12 | Warnings on every channel; refused approval is the net | §9, C19 |
| A13 | Capped deduction; day key; C3 owed | §7, §12, D7 |
| A14 | Part-shift break rule; hours freeze at approval | §8, D5 |
| A15 | One sentence per refusal code | §9, §10 |

False or stale claims corrected: F1 `maxBackdateDays` and the v3 slot shape (§2, §8); F2 "zero new SQL" (§3, §5);
F3 runner lines (§2, §4.4); F4 the X30 path (§2, §11); F5 `module_civil_days` (§2, §5, §6); F6 `overlap: 'allow'`
(§2, §7, C3); F7 the live exclusion `0088:80-82` (§2, §3); F8 the booking completes at its end (§2, §4.4, §8); F9
`booking_live_owner_slot` and the by-hand Hold (§4.4).
