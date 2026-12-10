# SHIFTS · Work schedules, breaks and time off as Customize building blocks

**Status: DESIGNED (2026-12-10, cloud design lane, docs only).** No product code, no migration written. Base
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
  `EXCLUDE USING gist (resource_key WITH =, occupied_interval WITH &&)` (`db/migrations/0050_booking_commitments.sql:71`);
  writer `north_star_internal.booking_apply` (`0126_booking_exact_sets.sql:2`), which maps the exclusion to
  `booking.noLongerAvailable` (`0126:242`). A shared worker has one diary across companies (X17 "Who can see a row").
- **Bookable resources and slots.** `declareBookableResource` / `declareBookingSlot`; the owner must be
  `entityOwned` (`packages/customization/src/booking-slot.ts:412-425`); slot choices fix `fulfilment: 'scheduled'`
  and `maxBackdateDays: 0` (`booking-slot.ts:89-90`) while the binding admits `0..31` (`packages/canonical-model/src/booking-binding-schema.ts:64`).
  A Party can be the resource (`BOOKING-SLOT.md` §3.6), narrowed to workers by `declareResourceEligibility`.
- **Resource blocks.** `declareResourceBlock` (`packages/customization/src/booking-rules.ts:43-47`) compiles
  `resourceBlocks: {fieldId, values}` (`booking-binding-schema.ts:34-40`): "the resource's own stored enum is one of
  these values", evaluated **undated** at the decision instant (`0090_booking_resource_blocks.sql:1-42`, company-
  scoped by `0131_booking_member_blocks.sql:1-30`). Dated unavailability today exists only as a class-member
  `recordOutage` commitment (`0131:120-125`, `booking-binding-schema.ts:184-195`).
- **Approval.** `requireApproval` on one lifecycle action, `requesterMayDecide` (`packages/customization/src/patch.ts:332-361`),
  runtime `platform.record_move_approvals` (`0119_record_move_approvals.sql:26`, decide `:240`).
- **A move that also does a booking step.** `addLinkedStep` (`patch.ts:369-388`, apply `apply/linked-step.ts:38`,
  runner `packages/postgres-provider/src/linked-step-runner.ts:357`); S1 does Hand over on the record a stored link
  names, and refuses a move that needs approval (`packages/canonical-model/src/linked-step.ts:230-233`).
- **Dated versions in a member.** `addRatePlanVersion` (`patch.ts:502-506`).
- **Company civil days.** `north_star_internal.module_civil_days` (`0113_company_civil_days.sql:3`), DST-correct.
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
exclusive, race-safe "not available": the gist exclusion (`0050:71`) refuses an overlapping hold from **every**
channel under the diary locks Booking already takes, with zero new SQL in the booking writer. `declareResourceBlock`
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
next day ("Day 3 Night overlaps Day 4 Day."); a shift shorter than 15 minutes or longer than 24 hours; an unpaid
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
worker or a bookable record type." "Technician already has shifts." Preview: "Adds to the Technician page: Set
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
  slotId: canonicalId, // a declared booking slot whose owner is `entity`
  resourceField: canonicalId, // a stored single link on `entity` to the slot's resource type
  from: canonicalId, to: canonicalId, // two date-time fields on `entity`
  wholeDaysField: canonicalId.nullable(), // a yes/no field: yes expands from/to to company civil-day bounds
  bookOn: label, // the lifecycle action that books (Approve)
  cancelOn: z.array(label).min(1).max(4), // actions that cancel the booking (Cancel, Withdraw)
  remove: z.literal(true).optional(),
});
```

Nothing here is time-off specific: the same member books "a maintenance window on a truck when its Inspection is
Scheduled" or "a training day on a fitter". The book step is the slot's own Hold then Confirm, both through
`platform.booking_apply`, **inside the move's transaction**, as LINKED-STEP's runner does for Hand over
(`linked-step-runner.ts:357`). Compile refusals (each one sentence with the affected ID): the owner is not
company-owned or not Customize-built; `resourceField` does not target the slot's resource type ("The Person field
must link to Technician, the type the Time off role books."); `bookOn`/`cancelOn` not actions of the owner's
lifecycle; `bookOn` reachable again after a `cancelOn` without passing a non-booking state (a second live booking
per role is impossible anyway, `booking_live_owner_slot`); a second member on the same slot.

## 5. Storage

No change to `platform.booking_commitments`, its exclusion, or `time_entry_revisions`. Three migrations, provisional
numbers renumbered at integration (`scripts/renumber-migrations.mjs`); all Critical (`db/migrations/**`).

**M1 `NNNN_work_schedules.sql` (slice 1).**
- `platform.work_schedule_revisions`: append-only (tenant, environment, schedule_id, revision, block_id,
  worker_entity_id, worker_record_id, company_id — the calendar company, `effective_from date`, `effective_to date
  NULL`, pattern_id, pattern_revision, `pattern jsonb` — the **frozen** pattern choices, `cycle_start date`, state
  `active|ended`, actor_principal_id, recorded_at, reason, release_id, request_key, invocation_id). Immutable
  trigger as `0133:98`.
- `platform.work_schedule_heads` with `EXCLUDE USING gist ((tenant_id,environment_id,worker_entity_id,
  worker_record_id) WITH =, daterange(effective_from, effective_to, '[)') WITH &&) WHERE (state='active')`: one
  live pattern per worker per date.
- `platform.work_schedule_exceptions`: append-only (worker, `civil_date`, kind `extra|off|replace`, start/end wall,
  unpaid break, reason, actor, `voids` revision). An `off` exception removes a shift with no pay meaning (swap,
  closure); it is not time off.
- `north_star_internal.schedule_apply(r, fence, action, key, input, actor)`: SECURITY DEFINER, READ COMMITTED,
  `SET timezone='UTC'`, `HUMAN` actors only, closed input keys, receipt replay, minted `manage` permission checked
  in `company_id` — the `time_apply` pattern (`0133:201`, `TIME-CLOCK.md` §8).
- Reads: `platform.schedule_windows(worker_keys, horizon)` → on-shift intervals per worker (pattern ∪ extra −
  off), bounded like X17 (31 civil days, 20 resources); `platform.schedule_for_record(...)` for the Shifts list and
  My shifts. RLS forced, no direct grants; execute granted to `north_star_runtime` only.

**M2 `NNNN_booking_on_move.sql` (slice 3).** No new table. Reads the move's `addBookingOnMove` binding from the
pinned catalog, computes the interval (whole days through `module_civil_days`, `0113:3`), and calls the existing
`booking_apply` hold and confirm with the move's attested grant. If the step needs only TypeScript in the move
executor (as LINKED-STEP S1 did), M2 is empty and is dropped; the BUILD decides and notes it.

**M3 `NNNN_time_day_breaks.sql` (slice 5).** Read only: `platform.time_day_summary(principal|record, days)` →
per person and `work_day`: worked (union of intervals), breaks taken, rule required, deducted, paid, scheduled,
outside-shift. Slice 6 adds the append-only `platform.time_day_breaks` that TIME-CLOCK slice 5's approval writes.

## 6. Schedules: time zone, DST, exceptions

- **Zone.** A schedule names one company; its calendar zone resolves wall times, using the calendar version in
  force on each civil day (the `work_day` rule, `TIME-CLOCK.md` §4.3).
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

1. **Worked W** = length of the **union** of the person's entry intervals that day, not the sum of `seconds` (under
   `overlap: 'allow'` two overlapping jobs are not double pay; per-entry `seconds` stay the job-cost basis).
2. **Required R** = sum of `unpaidMinutes` of every rule whose `afterWorkedMinutes` ≤ W.
3. **Taken T** = sum of gaps between union intervals of at least `takenGapMinutes`, inside the day's span.
4. `clockOut`: deducted 0; if T < R the day is marked "Short break: 15 of 30 min taken". `autoDeduct`: deducted =
   max(0, R − T) — a break already clocked out is never deducted twice (control C2). `none`: nothing.
5. **Paid** = W − deducted.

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
- **Approve** books the interval on the person's diary in the move's transaction. A conflict refuses the move and
  leaves the record Requested, with no booking and no receipt (control C5).
- **Cancel** (or Cancel from Approved) cancels that booking in the same transaction (control C6).
- **Changing Person, From, To or Whole days while a booking is live refuses** `bookingOnMove.fieldsLocked`: "This
  time off is approved. Cancel it and request the new dates." (control C7).
- **Backdating.** Sick today or yesterday needs a past start; slot choices fix `maxBackdateDays: 0`
  (`booking-slot.ts:90`). Slice 3 admits up to 31 for a slot used by `addBookingOnMove` (Q9).
- **Hours.** The request shows its scheduled hours: the intersection of the interval with the person's on-shift
  windows minus planned unpaid breaks: "Vacation Tue 15 – Thu 17 Dec: 30.00 scheduled hours." The diary blocks the
  whole interval, weekend included; only scheduled hours count as time-off hours (Q10).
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
- Refused approval: "Bea Kovač is booked on R-204 (Technician) on Wed 16 Dec 08:30–10:30. Move that booking first,
  then approve." Unreadable job: "Bea Kovač has other bookings in that time that you cannot see."
- Review warnings: "Bea Kovač is off shift on Sat 12 Dec (works Mon–Thu 06:00–16:30)." "Bea Kovač has asked for time
  off that covers this time. It is waiting for approval."

Warnings are computed at read time from `schedule_windows` and the pending requests; nothing is stored on the
booking, so a hold made by any channel shows the same mark on the desk.

## 10. Refusal codes (registered with one sentence each)

`schedule.inputRefused`, `schedule.humanOnly`, `schedule.requestKeyConflict`, `schedule.overlapsExisting` ("Bea
Kovač already follows Day shifts from 7 Dec. End that schedule first or start this one after it."),
`schedule.patternRetired` ("4x10 Mon–Thu is no longer offered. Choose another pattern."),
`schedule.cycleStartInvalid` ("A weekly pattern starts on a Monday."), `schedule.notWorker` ("Ana Ruiz is a
customer, not a worker."), `schedule.exceptionChanged`, `bookingOnMove.resourceEmpty` ("Choose who the time off is
for before approving."), `bookingOnMove.intervalInvalid` ("The time off ends before it starts."),
`bookingOnMove.fieldsLocked`, `bookingOnMove.backdatedTooFar` ("Time off can start at most 31 days ago.").

## 11. Critical paths

`db/migrations/**` (M1, M2 if non-empty, M3); RLS and grants in them; the move executor's booking step
(LINKED-STEP's runner area, `linked-step-runner.ts`) because a missed step leaves an approval without a booking; the
X30 approved-move path (`serving-gateways.ts:442-448`) in slice 4. Not touched: `booking_commitments`, the posting
kernel, `time_entry_revisions`.

## 12. Tests and expected-red controls (silent-harm claims only)

| ID | Claim | Expected-red mutation → failing observation |
| --- | --- | --- |
| C1 | Break rules never rewrite entries | Day summary writes a correction revision → byte-equality of `time_entry_revisions` before/after fails |
| C2 | No double deduction | Deduct R instead of max(0, R−T) on a day with a 45-min clocked gap → paid 30 min short |
| C3 | Union, not sum | Sum `seconds` under `allow` with two overlapping 4 h entries → worked 8 h, assertion 4 h fails |
| C4 | Approved time off blocks every channel | Approve moves state but skips the step → web Hold, kit set Hold and assistant Hold succeed; two-session race test: exactly one of approve/hold wins |
| C5 | Approve is atomic | Run the step after the move commits → record Approved with no booking |
| C6 | Cancel frees the diary | Skip cancel step → a new Hold on those hours is refused |
| C7 | Booked fields locked | Remove the guard → record dates and diary interval disagree |
| C8 | No cross-company detail | Bypass booking-detail authorization in the window projection → payload of company B contains "Time off" or "Sick" |
| C9 | One live schedule per date | Drop the heads exclusion → two schedules, double scheduled hours |
| C10 | DST from instants | Length from wall times → fall-back night 8 h, assertion 9 h fails |
| C11 | Frozen pattern | Resolve the pattern from the current release → past scheduled hours change after a pattern edit |
| C12 | Requester never approves own (slice 4) | `requesterMayDecide: true` compiled → Bea approves her own request |

Plus tests: pending request warns and holds; off-shift warns; whole-day bounds at a DST day and a non-midnight
business day; exception void; unlinked viewer sees zero rows in My shifts with the W5 disclosure; drafter evals
SH01–SH03, BR01–BR02, TO01; five unrelated business definitions per X17 slice-1 practice.

## 13. Slices (smallest first; each ends in a test under ten minutes)

1. **Patterns and schedules** — `declareShiftPattern`, `addWorkSchedule`, M1, Shifts list, My shifts. *Test it
   yourself:* in Customize add "4x10" by the form and "two-week days/nights" by the drafter; add Shifts to
   Technician; set Bea on 4x10 from Monday; add an extra Friday shift; sign in as Bea at 390 px and open My shifts;
   try a second overlapping schedule and read the refusal.
2. **The desk knows shifts** — shading in `calendarResourceRows`, review warnings on Hold. No writer change.
   *Test:* open Wednesday's desk, see Bea's off hours shaded; hold Bea on Saturday, read the warning, hold succeeds,
   bar marked Outside shift.
3. **Time off books the diary** — `addBookingOnMove`, M2, backdate admission, fields lock, refusal sentences. Uses a
   permission-guarded Approve. *Test:* Bea requests Tue–Thu vacation; the desk warns on a Wednesday hold; a lead
   approves; Wednesday hold now refused with the sentence; Cancel; the hold succeeds; approve over a held job and
   read the refusal naming R-204.
4. **Approval** — `requireApproval` on Approve, lifting `linked-step.ts:230-233`'s equivalent for
   `addBookingOnMove` only; the approved-move path runs the step. *Test:* Bea cannot approve her own request; the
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
- Q9 Backdating time off? **Up to 31 days, only for slots booked by `addBookingOnMove`.**
- Q10 Weekend inside a vacation week? **Blocked on the diary, 0 hours counted.**
- Q11 Can company B see that a shared worker is off shift? **Yes, as anonymous shading; never the pattern or reason.**

## 16. Not verified (cloud lane)

- Whether hold+confirm in one transaction is admitted by `booking_apply` for a `scheduled` unit slot without the
  BOOKING-SLOT-UI `book` verb (`booking-slot.ts:94-104`); if not, slice 3 adds `book` to the slot first.
- Whether an existing declaration can lock fields while a state holds; if none, slice 3's guard sits in the
  record writer path and is named there.
- Whether `calendarResourceRows` can draw a background (non-booking) band; slice 2 may need a composition key and a
  surface floor raise.
- Whether the first-party Party worker page is a Customize-built record page that can carry `addWorkSchedule`'s
  Tasks; if not, slice 1 uses a Customize Technician type and the Party path follows.
