# SCHEDULER-SHARED — one routine/recurrence block for scheduled reports, AI routines and recurring journals

Status: DRAFT (design; design read owed). Docs only, no code. Packet `SCHEDULER-SHARED-DESIGN`, base
`origin/packet/TRAIN-3` `5ea65f0f` (migration top 0140). Chartered by the REPORT-BUILDER design read, amendment 21, and
the GL-CLOSE-FX orchestrator ruling of 2026-12-11 (RECUR-1 waits for this design).

**Inputs read.** REPORT-BUILDER note §1, §2.6, §4 M2 and its design read (amendments 18, 21; `origin/packet/REPORT-BUILDER-DESIGN`);
AI-EMPLOYEE note §1-§6, §14-§15 (`origin/packet/AI-EMPLOYEE-DESIGN`) and its S1 build (`origin/packet/AI-EMPLOYEE-S1`,
migration `0138_ai_employee_accounts.sql`, renumbered at merge); GL-CLOSE-FX note §M-RECUR/§M-REVERSE, D9 and its design read
(amendments 8, 15, 30, worker-registration conflict); REVREC-ASSETS note §2.6, §10 Q1 and its read (amendments 12, 18, 23).
Code at the base, cited below. Not opened: `workflow-execution.ts` beyond its clock type, X5-DOCGEN (not on this base).

## 0. The answer in five lines

1. **One block**: a schedule store, one pure `calendarRecurrence` function, one occurrence table that is the "fired once" fact,
   one worker on the existing supervised poll, and kind handlers (`report.deliver`, `agent.run`, `record.repeat`, `notice`).
2. **A sessionless run acts as its own principal** (an AUTOMATION principal per schedule, or the AI employee for a routine),
   **for a named person** (the holder) under a **standing authority** row: live holder grants ∩ the scope saved with the
   schedule ∩ one company, checked in SQL in every call's own transaction. It never acts *as* a person and never sends as one.
3. **A report is read as its recipient and delivered only to that recipient.** The holder's live permission is the gate.
4. **Never twice:** one occurrence per (schedule, civil date), inserted once; one effect per (occurrence, recipient or step),
   held by unique keys and receipts, never by timing. DST and zone changes cannot mint a second civil date.
5. **The scheduler stays off outside the local demo** (ADR-0073). Nothing here turns it on.

## 1. What exists today (`5ea65f0f` unless a branch is named)

| Block | What it does now | Where |
| --- | --- | --- |
| Worker supervision | One pass at a time over registered workers, 1 s interval, drains on shutdown | `packages/postgres-provider/src/worker-scheduler.ts:1-35` |
| Scheduler switch | `NORTH_STAR_WORKFLOW_SCHEDULER=on` plus two role URLs (`north_star_workflow_worker`, `north_star_runtime`); started **only when `identityMode === 'LOCAL_DEMO'`** with registrations `[registerBookingDueWork, registerDiscussionInboxWork]` | `workflow-worker.ts:172-250`; `apps/api/src/composition-root.ts:271-279`; ADR-0073 `:40-43` (off until sign-in item 1) |
| Workflow pass | Enumerate scopes on the worker pool, claim, tick on the runtime pool; separate pools keep enumeration off the request role | `workflow-worker.ts:21-63` |
| Claim lock | `pg_try_advisory_xact_lock(hashtextextended('northstar.workflow-consume/v1:<tenant>/<env>'))` per scope | `workflow-consumer.ts:302-311` |
| Timers | `workflow_timers` (run, cursor ≤ 63, due_at) for workflow bodies only | `db/migrations/0036_workflow_substrate.sql:156-165` |
| Date triggers | `workflow_date_registrations`: one row per (workflow, record, field), states armed/past/unarmed/invalid/closed/fired; **a fired row never changes**; late firings fire and are marked; "activation never fires a burst" | `0097_scheduled_field_registrations.sql:4-42`, `:128-194`, `:196-210`; `canonical-model/src/workflow-schedule.ts:369-442` |
| Wall time → instant | `localWallInstant`: a repeated time takes the earlier instant; a time in a DST gap takes the first valid instant after it (ADR-0083 A1) | `workflow-schedule.ts:169-205` |
| Field-relative schedule | `resolveScheduleInstant` (date anchors at the business-day boundary in the company zone); **no calendar recurrence** | `workflow-schedule.ts:233-345`; gap `schemas.ts:3611` (AI-EMPLOYEE §1) |
| Company calendar | Versioned `time_zone`, `business_day_boundary`, `week_start`, `fiscal_year_start_month`, `effective_from`; `business_calendar_at`, `business_day_of`. **No holidays** | `0073_business_calendar.sql:23-56`, `:128-161` |
| Monotonic floor | Booking sweep decides at `greatest(decision_floor, booking_now())` and stores the floor | `0059_booking_fulfilment.sql:100-125` |
| Sessionless authority (workflow) | One synthetic AUTOMATION principal per definition; each call = live actor decision ∩ the **activation approver's grants captured at activation**, same company, same policy version; release pin checked | `0036:29`, `:66`; `workflow-gateway.ts:117-221`; `0038:170-186` |
| Sessionless authority (AI, S1 branch) | `ai_employee_issuances` (AI, person, company; only ends); `ai_employee_may_act` and `ai_employee_person_grants` read **live** inside the decision transaction; trust trigger refuses an AGENT write whose AI is stopped or issuance ended; an AI is never initiating/approving human | S1: `0138:19-50`, `:326-385`, attribution guard after `:385`; `current-policy.ts:351-395`; `runtime/src/request-context.ts:26-150` (`agentDelegationOf`) |
| Ledger authority | Every ledger write consumes a human-attested grant, 15 minutes, in the write transaction; **no automation path** | `0074_ledger_books_by_hand.sql:318-342` |
| Receipts | Release-free key (tenant, env, action, key) | `0010_semantic_operation_receipt_scope.sql:6-13` |
| Inbox | `personal_inbox`: channel CHECK `staffDiscussion/v1`, FK to a thread and message, recipient FK to `staff_accounts`; **no file, no other channel** | `0066_personal_inbox.sql:17-37` |
| Files | Blob store PNG/JPEG/PDF only, 20 MiB, scanner required | `canonical-model/src/documents.ts:36-38` |
| Outward email | Every send approved by a person with a fresh passkey proof; unattended sending is a separate owner ruling | ADR-0088 `:3`, `:23-24` |
| Recurrence designs (not built) | RB-10 `report_schedules` + occurrences (REPORT-BUILDER §2.6, §4 M2); AI S3b `calendarRecurrence` trigger (AI-EMPLOYEE §4); GL `ledger_recurring_templates`/`_occurrences` (GL §M-RECUR); REVREC runs (§2.6); SERVICE-DIST-GAPS S17 "Repeat and due" | branches above |

Three designs each drew their own recurrence, claim loop and run identity. This note draws them once.

## 2. The block

**(a) General form.** *A saved intention to do one kind of thing for one company on a calendar rule, owned by a person, run
with no session under that person's standing authority, at most once per occurrence.* **(b) Used unchanged by:** "email me
open AR by customer every Monday 8am" (report), "every weekday at 7am Rae lists overdue rentals" (AI routine), "rent journal on
the 1st, insurance on the last day of each quarter" (recurring draft), and later a maintenance work order every 90 days or a
recurring invoice (S17). **(c) Narrower on purpose:** at most one occurrence per civil day; one company per schedule; the
company calendar's zone; no sub-daily rules; no holiday calendar (named gap: 0073 has none).

### 2.1 `calendarRecurrence` — one pure function (`packages/canonical-model/src/calendar-recurrence.ts`)

Rule `calendar-recurrence/v1` (canonical JSON, ≤ 2 KiB, closed shape):

| Key | Shape |
| --- | --- |
| `pattern` | `{ kind: 'weekly', weekdays: 1-7 set (ISO), everyWeeks: 1-4 }` · `{ kind: 'monthly', day: 1-31 \| 'last', everyMonths: 1 \| 2 \| 3 \| 6 \| 12 }` |
| `at` | `'HH:MM'` local wall time, or `'businessDayStart'` (the calendar's boundary; for date-grain kinds) |
| `start` | civil date (first eligible day; also the anchor for `everyWeeks` / `everyMonths`) |
| `end` | optional: `{ until: civil date }` or `{ count: 1-999 }` |

Monthly, quarterly and yearly (RECUR-1) are `everyMonths` 1/3/12. Day 29-31 clamps to the month's last day (GL amendment 8);
a yearly Feb 29 lands on Feb 28 in other years.

```ts
calendarRecurrence(rule, calendar: readonly CalendarVersion[], after: OccurrenceKey | null, through: Instant, limit ≤ 400)
  → { occurrences: { key: 'YYYY-MM-DD'; dueAt: Instant; calendarVersion: number }[]; next: { key; dueAt } | null }
  | { refused: 'recurrence.invalid' | 'calendar.undeclared' | 'calendar.zoneUnknown' }
```

- **The occurrence key is the civil date** in the company zone, never the instant. A DST fold therefore cannot produce two
  occurrences, and a wall-time edit on a day that already fired cannot produce a second one (§5).
- `dueAt` = `localWallInstant(civil date + at, zone of the calendar version effective at that local date)`: gap → first
  valid instant after (2027-03-14 02:30 America/Toronto fires 03:00 EDT); fold → earlier instant (2027-11-07 01:30 fires
  once, EDT). Reuses `workflow-schedule.ts:174`, no second DST rule.
- Pure: no clock, no I/O; the calendar versions are input. Property tests (§7) run it over 2026-2030 in four zones.
- Shared by RB-10, S3b, RECUR-1 and the preview ("Next: Mon 14 Dec 08:00, Mon 21 Dec 08:00, …").

### 2.2 Schedule kinds (host registry, one handler per kind)

```ts
interface ScheduleKind { id; payloadSchema; scopeFor(payload) → (permission, resource)[];   // the ceiling saved with it
  executionPrincipal: 'automation' | 'aiEmployee'; catchUp: 'each' | 'latestOnly'; staleAfter: Duration | null;
  run(occurrence, ctx) → outcome }   // idempotent by (schedule, occurrence key, step)
```

| Kind | Owner packet | Effect per occurrence | Writes |
| --- | --- | --- | --- |
| `report.deliver` | RB-10 | Run a saved/released report once per resolved recipient **as that recipient**; store the bounded result; inbox entry | read-only + delivery rows |
| `agent.run` | AI S3b | Start one agent run, origin `routine:<id>@<key>` (unique) | whatever the run's confirmation settings allow |
| `record.repeat` | GL RECUR-1 (S17 reuses) | Copy the template record through the target's create operation (X5-DOCGEN `create` if on main) | one record (a Books **Ready draft**; never the ledger writer) |
| `notice` | SCHED-4 (REVREC uses) | Inbox notice computed by a registered read ("14 schedule lines due through 30 Nov, CAD 3,200") | inbox only |

The kind is stored as text matching `^[a-z]+\.[a-zA-Z]+$`; an unknown kind fails its occurrence (`kind.unknown`), visibly. Adding
a kind is a host change, not a migration.

## 3. Data model and migration (M-SCHED, Critical: `db/migrations/**`, RLS, grants)

All tables in `platform`, forced RLS, no grants on tables, written only by SECURITY DEFINER functions with
`search_path = pg_catalog, pg_temp` (0138's pattern). No delete path (refusal trigger, as 0012/0138).

- `schedules` (tenant, env, company_id, schedule_id PK; kind; owner_principal_id; authority_id FK; automation_principal_id
  (generated, unique, disjoint from staff and AI accounts by trigger as `ai_accounts_disjoint`); revision; recurrence jsonb;
  payload jsonb ≤ 16 KiB; catch_up; stale_after interval null; state `active|paused|ended|suspended`; suspended_reason
  (`holder`, `authority`, `release`, `calendar`); armed_at; next_key; next_due_at; calendar_version; dependency_digest
  (AI-EMPLOYEE §4 F9); due_floor timestamptz (monotonic, §5)). Index on (tenant, env, next_due_at) WHERE state='active'.
- `schedule_revisions` (schedule_id, revision, recurrence, payload, scope_digest, actor, created_at): append-only.
- `schedule_occurrences` (tenant, env, schedule_id, **occurrence_key** civil date; PK (tenant, env, schedule_id,
  occurrence_key); due_at; schedule_revision; state `due|claimed|done|withheld|failed|skipped`; skip_reason
  `paused|superseded|stale|beforeArmed|suspended|ended`; lease_until; attempts; finished_at; outcome jsonb (kind refs:
  record id, run id, delivery counts)). Terminal states never change (trigger, as `0097:196-210`). **This is the generic
  occurrence table GL amendment 8 and S17 name**; RECUR-1 adds no `ledger_recurring_occurrences`.
- `standing_authorities` (§4).
- Definers: `schedule_save` / `_pause` / `_resume` / `_end` / `_take_over` (runtime role, as the holder's session);
  `schedule_claim_due(limit)` (worker role: `FOR UPDATE SKIP LOCKED` on due schedules, inserts occurrences
  `ON CONFLICT DO NOTHING`, applies catch-up, advances `next_*`, returns claimed rows with a lease); `schedule_finish`
  (occurrence, outcome); `standing_authority_*` (§4). Worker sees schedules only through these.
- **Consumer migrations stay with consumers:** `schedule_deliveries` (RB-10), the inbox channel (SCHED-4), `agent_runs.origin`
  uniqueness (S3b). REPORT-BUILDER's M2 collapses into SCHED-2 + RB-10's deliveries table.
- Pre-tenant (ADR-0066): any refused storage change is a re-baseline. No existing row changes; no default behaviour changes.

## 4. Trust path for sessionless runs (Critical: `trust/**`, current-policy, RLS)

### 4.1 Who it acts as

| Kind | Execution principal (audit) | On behalf of (initiating human) | Delegation | Effective authority on every call |
| --- | --- | --- | --- | --- |
| `record.repeat`, `notice` | `AUTOMATION` = the schedule's own principal | holder | authority_id | **live grants(holder) ∩ scope ceiling ∩ company** |
| `agent.run` | `AGENT` = the AI employee | routine author (holder) | authority_id (S2 run row links it) | live role(AI) ∩ live grants(holder) ∩ ceiling ∩ company; AI setting "routine authority = full role" drops the holder term and makes the owner who set it the holder (AI-EMPLOYEE §4) |
| `report.deliver` | `AUTOMATION` = the schedule's principal, **viewer = recipient** | holder | authority_id + occurrence | gate: holder live-holds `report.schedule` and the report read; rows, fields, links, export: **live grants(recipient)** via `authorizeReportBody`, read-only transaction |

Never `HUMAN`; never the recipient as actor; never sends as anyone. The holder is the person who saved the schedule (or the owner
who took it over).

### 4.2 The standing authority

`standing_authorities` (tenant, env, authority_id, company_id, holder_principal_id (an active staff account), execution kind
and principal, purpose kind, **scope** = sorted (permission, resource) list from `scopeFor(payload)`, scope_digest, proof_ref,
granted_at, expires_at null, revoked_at, revoked_by, revoked_reason). It only ever ends (trigger, as `ai_issuance_only_ends`).
It generalises S1's issuance: an issuance ends with the chat; an authority stands until revoked. S3a uses it for **all**
routines, not only calendar ones.

- **Issued** by `standing_authority_issue` in the holder's own request: the holder must live-hold every scope entry in the
  company now ("You can only schedule what you can do yourself"); signed-in mode needs a passkey proof under 5 minutes
  (0055 pattern, authority-widening act); LOCAL_DEMO uses the demo actor. Saving a schedule and issuing its authority are one
  transaction. Editing a schedule whose new scope is not ⊆ the old re-issues (new proof).
- **Checked live** by `standing_authority_may_act(authority, occurrence, company)` (STABLE definer, read in the decision's own
  transaction, as `ai_employee_may_act`): authority not revoked or expired; holder's staff account active; schedule active;
  occurrence `claimed` by this principal with an unexpired lease; company matches. Then
  `standing_authority_holder_grants(authority, permission, resource)` (as `ai_employee_person_grants`) gives the holder's live
  grants; the current-policy branch intersects them with the scope ceiling (and the AI's role for AGENT).
  `standing_authority_viewer_grants(authority, occurrence, viewer, …)` returns a recipient's live grants **only when the
  viewer is in that occurrence's frozen recipient list** (RB-10).
- **At the write:** the trust trigger (extending 0138's attribution guard) refuses a SUCCEEDED row whose delegation is an
  authority that is ended, whose initiating human is not its holder, or whose company differs — the off switch inside the write
  transaction, `FOR SHARE` on the authority so a revoke and a write serialise.
- **Request context:** a `standingDelegation` claim (authorityId, occurrenceId, holderId, companyId, viewerId?) validated and
  read back like `agentDelegationOf` (S1 `request-context.ts:26-150`). The worker never mints a context for a staff principal.

Why not the workflow model (approver grants captured at activation, `workflow-gateway.ts:155-207`)? A capture outlives a
demotion. Why not "act as the holder"? The audit would say a person acted while nobody was present, and the scope would be
the person's whole role. **Recommended: D2, D3.**

### 4.3 Revocation, when the person loses access

| Event | Effect | When |
| --- | --- | --- |
| Holder loses a grant in the scope, or the company membership | Calls needing it deny (live read); the sweep in each pass marks the schedule `suspended: holder` and notifies the company's owners | next call; sweep within one pass |
| Holder's staff account deactivated | Same, all of their schedules | next call |
| Holder or an owner revokes the authority / ends the schedule | `revoked_at`; the trust trigger refuses the next write; claimed occurrences finish `withheld` | next write |
| Expiry (owner setting, D6) | Treated as revoked; the holder is reminded 14 days before | at expiry |
| Recipient loses access (RB-10) | That recipient `withheld`, "This scheduled report is not available to you."; the holder notified; others still delivered | that occurrence |
| Opening a stored delivery later | Re-checks the viewer live; refused if they lost access since | every open |
| Release dependency digest changes | Unchanged digest carries forward with an audit row; changed → `suspended: release` until re-saved (AI-EMPLOYEE F9) | next pass |
| AI employee stopped/retired | 0138's off switch refuses the write | next write |

**Take over:** an owner may take a suspended schedule over; that is a **new authority issued by the owner's own act** (proof,
own grants as ceiling), never a transfer of the old one. A suspended schedule never resumes by itself when access returns:
the holder resumes it (no surprise backlog, §6).

## 5. Idempotency: an occurrence never fires twice

1. **One row per civil date.** `schedule_occurrences` PK (schedule, occurrence_key); `schedule_claim_due` inserts with
   `ON CONFLICT DO NOTHING` and only the inserting transaction proceeds. Two workers, a restart, a clock step or a re-saved
   wall time cannot add a row for the same day.
2. **One claimer.** Per-scope advisory lock (`workflow-consumer.ts:307-311` pattern) plus `FOR UPDATE SKIP LOCKED` on the
   schedule rows; a lease (`lease_until`, 5 min) on the occurrence.
3. **One effect.** Every handler write carries the idempotency key `hash('schedule/v1', schedule_id, occurrence_key, step)`
   into the operation receipt (`0010:6-13`, lookup never filtered by release, AI-EMPLOYEE A 7) **and** a unique target:
   `schedule_deliveries` (occurrence, recipient); `agent_runs.origin` unique; the repeated record's generation key (schedule,
   occurrence_key). A lease expiry after a committed effect re-runs the handler, which finds its receipt and only finishes.
4. **Terminal is final.** `done`/`withheld`/`failed`/`skipped` never change (trigger). Retry is a staff action that moves a
   `failed` occurrence back to `due` within its stale window, keeping the key.
5. **Clock.** Due-ness is decided in SQL at `greatest(schedules.due_floor, clock_timestamp())` and the floor is stored (0059
   pattern), so the WSL backward step (AGENTS §8) cannot re-open a decided instant; correctness never depends on it (1-3).
   The worker's clock is injectable (`WorkflowBusinessClock`, `workflow-execution.ts:192`) for tests.

## 6. Time zones, DST, missed runs and catch-up

- **Zone:** the company's business calendar version effective at the occurrence's local date (`0073:128-145`). No calendar →
  the schedule is saved `suspended: calendar` with "Set your company's time zone before scheduling."; it arms when one exists.
  A calendar change re-derives `next_*` for schedules whose stored `calendar_version` differs; occurrences already inserted keep
  their instant. Recipients in other zones get the company's time ("Mondays 08:00 Toronto time").
- **DST:** §2.1. One occurrence per civil date in every zone, including half-hour shifts (Australia/Lord_Howe).
- **Armed, never a burst.** Occurrences with due_at before `armed_at` (save or resume) are never fired; a new schedule with a
  past `start` starts at the next occurrence (mirrors 0097's activation rule, `workflow-schedule.ts:369-379`). RECUR-1's save
  may offer "Also create the 3 past occurrences" with the count shown (≤ 24), unticked by default (D8).
- **Missed while the worker was off or behind** (inserted late by `schedule_claim_due`, always recorded):

| Policy | Behaviour | Default for |
| --- | --- | --- |
| `each` | Every missed occurrence fires, oldest first, marked late | `record.repeat` (each month's draft must exist, keyed by its date) |
| `latestOnly` | Only the most recent fires; older ones `skipped: superseded` | `report.deliver`, `agent.run`, `notice` |
| `staleAfter` | An occurrence more than this late is `skipped: stale` instead of firing | reports 24 h; AI routines 2 h (owner setting); none for `record.repeat` |

  The schedule page lists missed occurrences in words ("Missed 4 runs while scheduled work was off; ran the latest."). A
  skip is never silent and never consumes a later key. **Paused** → occurrences are `skipped: paused` and never fire on resume
  (GL amendment 30). **Ended** or `count` reached → nothing more.
- **Bound per pass:** ≤ 100 occurrences per pass per tenant, oldest due first; the rest wait for the next pass.

## 7. Invariants, refusals and tests

**Invariants.** S1 at most one occurrence per (schedule, civil date) and one effect per (occurrence, recipient or step). S2
nothing fires before its due instant, before `armed_at`, or while paused, suspended or ended. S3 every sessionless call is
authorized live in its own transaction: authority open, holder active, live holder grants ∩ scope ceiling ∩ company (∩ AI role;
recipient grants for report reads); no grant is cached or captured. S4 attribution is AUTOMATION or AGENT with the holder as
initiating human and the authority as delegation; never HUMAN. S5 a schedule confers no grant; its scope ⊆ the holder's grants
at issue. S6 a missed occurrence is recorded, never dropped silently. S7 one zone rule and one DST rule (`localWallInstant`).
S8 (I0) `report.deliver` and `notice` hold a read-only transaction; no kind in this design writes the ledger. S9 tenant and
company isolation by forced RLS; the worker reads only through definers.

**Refusals (plain words; all before any effect):**

| Case | Sentence |
| --- | --- |
| No weekday / bad day / sub-daily | "Pick at least one day." · "A schedule runs at most once a day." |
| No company calendar | "Set your company's time zone before scheduling." |
| Holder lacks a scope permission at save | "You can only schedule what you can do yourself." |
| Scheduler not running in this setup | Saved; banner "Schedules are saved but won't run until scheduled work is switched on." |
| Suspended, holder lost access | "Paused: Maria no longer has access to Invoices. An owner can take this schedule over." |
| Recipient not a person who signs in here | "Schedules go to people who sign in here." (REPORT-BUILDER D4) |
| Recipient lacks a grant | "This scheduled report is not available to you." |
| AI may not create routines (setting off) | "Rae can suggest this routine; a person needs to save it." |
| A money-moving kind (none yet) | "Scheduled postings need an owner's decision first." |
| Authority expired | "This schedule's permission ended on 3 Dec. Renew it to keep it running." |

**Expected-red controls** (`test/evidence/SCHED-*.expected-red.json`, one mutation each, silent-harm claims only):

| Id | Claim | Mutation → named test red |
| --- | --- | --- |
| C1 | One occurrence per civil date | drop the PK on (schedule, occurrence_key); two concurrent `schedule_claim_due` → two drafts (`test/postgres/schedule-occurrences.test.ts`) |
| C2 | Reclaim does not repeat an effect | `record.repeat` omits its idempotency key; crash after create, before finish; lease expires → second draft |
| C3 | Revoke stops the next write | `standing_authority_may_act` ignores `revoked_at` → revoked schedule still creates a draft (`test/postgres/standing-authority.test.ts`) |
| C4 | Authority is live, not captured | intersect with the scope list instead of live holder grants → demoted holder's schedule still writes |
| C5 | Scope ceiling | drop the ceiling → a `notice` schedule's principal runs a create operation its holder could do |
| C6 | Viewer binding | `standing_authority_viewer_grants` skips the recipient-list check → schedule principal reads as a non-recipient |
| C7 | Attribution | trust trigger stops checking delegation holder = initiating human → a write records another person as initiator |
| C8 | DST fold | key occurrences by instant → 2027-11-07 01:30 Toronto fires twice (`test/unit/calendar-recurrence.test.ts`) |
| C9 | DST gap | resolve a gap time by the standard offset → 2027-03-14 02:30 fires 01:30 EST, before its time |
| C10 | Day clamp | no clamp → monthly day 31 skips February (or rolls to 3 Mar) |
| C11 | Paused produces nothing | resume fires the paused backlog (GL amendment 30) |
| C12 | No burst / no silent drop | `latestOnly` fires all 7 missed reports → red; `each` drops 2 missed drafts → red; past `start` fires backlog → red |
| C13 | Read-only report delivery | report handler outside the read-only transaction; a write attempt succeeds (REPORT-BUILDER amendment 22) |
| C14 | Holder loss suspends | sweep skipped → a deactivated holder's schedule stays `active` and its occurrences fail silently instead of notice |

Plain tests (no red owed): property tests of `calendarRecurrence` (strictly increasing keys, one per date, `count`/`until`
respected, every key is a matching weekday/day) over 2026-2030 in Etc/UTC, America/Toronto, America/Vancouver,
Australia/Lord_Howe; Feb 29 yearly; `everyWeeks`/`everyMonths` anchored at `start`; calendar version change mid-range.

## 8. Packets (about one day each; one trunk, each cut from `main`)

| Packet | Scope | Critical | Migration | Depends on |
| --- | --- | --- | --- | --- |
| **SCHED-1** | `calendarRecurrence` pure function + rule schema + preview text + C8-C10 + property tests | no | no | — |
| **SCHED-2** | M-SCHED store (schedules, revisions, occurrences, definers), `ScheduleWorker` registered beside the workflow worker (`composition-root.ts:271-279`), claim/lease/finish, catch-up, pause/resume/end, a test-only kind; C1, C2, C11, C12 | yes | yes | SCHED-1 |
| **SCHED-3** | `standing_authorities`, issue (proof), may_act, holder/viewer grants, revoke, expiry, holder-loss sweep, trust-trigger extension, `standingDelegation` claim, current-policy branch; C3-C7, C14 | **yes** (trust, RLS, current-policy) | yes | SCHED-2, **AI-EMPLOYEE-S1 merged** (same `current-policy.ts` and `request-context.ts`; serial) |
| **SCHED-4** | Inbox channel `schedule/v1` (notice and delivery entries; widens the 0066 CHECK), `notice` kind, owners' notices for suspensions | yes (inbox RLS) | yes | SCHED-3 |
| **SCHED-5** | Schedules screen (mine; company view for owners: suspended, missed), pause/resume/end/take over/renew, refusals, the "not running in this setup" banner; drafter kind `draftSchedule` (AI proposes; saving asks per REPORT-BUILDER D7) | no | no | SCHED-4 |

Consumers (owned by their designs, each about one day): **RB-10** (`report.deliver`, `schedule_deliveries`, stored result,
inbox delivery, XLSX/CSV on open with receipt; C13) after SCHED-4, RB-3b, RB-2b · **S3b** (`agent.run`, origin uniqueness,
routine authority setting mapped to §4.1) after SCHED-3, AI S2, S3a · **RECUR-1** (`record.repeat`; Books journal template as a
declared record; draft create through the existing path; GL amendment 8) after SCHED-3 · **SCHED-RUN-1** uses `notice` for
"postings due" (inside its own day) after SCHED-4. Migrations and rungs ride the train one at a time.
Waves: W1 SCHED-1 ‖ (AI-EMPLOYEE-S1 landing) · W2 SCHED-2 · W3 SCHED-3 · W4 SCHED-4, RECUR-1 · W5 SCHED-5, RB-10, S3b.
About five lane-days for the block; four calendar days to RECUR-1, five to RB-10 (serial on migrations and current-policy).

### How each consumer sits on it

- **RB-10 (REPORT-BUILDER §2.6, M2).** Its `report_schedules` becomes a `schedules` row of kind `report.deliver` (payload:
  report ref, preset, recipients ≤ 25 people or a role, format); its occurrences table is ours; it adds only
  `schedule_deliveries` (occurrence, recipient, outcome `delivered|withheld|refused`, result ref, export receipt).
  Recipients are resolved and frozen on the occurrence at claim. Each recipient is a separate read in its own read-only
  transaction under the 5 s deadline, serial per tenant (REPORT-BUILDER §3.6). O6 holds by construction: the stored result is
  what an on-demand run by that recipient with the same preset and captured business date returns.
- **AI-EMPLOYEE S3b (§4).** The `calendarRecurrence` trigger *is* a `schedules` row of kind `agent.run` pointing at an
  `ai_routines` row; S3a's authority modes and `suspended_author` map onto §4.1-4.3 (one mechanism; S3a adopts
  `standing_authorities` for event-triggered routines too). The routine's own budget and confirmation settings govern the run.
- **GL-CLOSE-FX RECUR-1 (amendment 8).** "Repeat this record" = kind `record.repeat`; `ledger_recurring_templates` and
  `_occurrences` are not built. The generator never calls the ledger writer; drafts land Ready for one batch confirm (D9 A).
  `catchUp: each`. Paused/ended produce nothing (C11). S17 reuses the same kind for invoices and work orders.
- **REVREC-ASSETS SCHED-RUN-1 (§2.6, amendments 12, 23).** **Fits only partly.** The run's line posting is a job queue under one
  confirmed grant (`ledger_schedule_runs`/`_run_lines`, claimed `SKIP LOCKED`), not a recurrence: it stays REVREC's, registered
  on the same supervised poll. The monthly "postings due through 30 Nov" reminder is a `notice` schedule. **Automatic monthly
  posting** (amendment 23's setting, and GL D9's automatic reversal) needs a standing authority that a ledger consume path
  accepts in place of the 15-minute grant (`0074:321-342`): a posting-kernel change and a ruling on money (STOP (a)). Not
  designed here; it would be kind `ledger.run` on this block after the owner rules.
- **REVERSE-1** is a dated obligation per entry, not a recurrence; it shares only the worker registration (GL read).

## 9. Decisions (Recommended choice marked)

- **D1 One block, host-registered kinds.** **Recommended.** (Alt: each consumer keeps its own table: three loops, three DST rules.)
- **D2 Identity of a sessionless run** (identity ruling, owner): **Recommended:** its own AUTOMATION principal per schedule (the
  AI employee for routines), holder as initiating human, authority as delegation. Alt A: act as the holder (audit says a person
  acted while absent). Alt B: workflow-style captured approver grants (outlives a demotion).
- **D3 Authority = live holder grants ∩ saved scope ceiling ∩ company** (∩ AI role). **Recommended.** A "send a report"
  schedule can never post, even when its holder can.
- **D4 Reports are read as the recipient** (rows, fields, links, export) and delivered only to that recipient; the holder's
  live schedule and read permission is the gate. **Recommended.** Alt: also intersect the holder's row policy (stricter; two
  issued predicates per link; protects nothing the recipient could not see anyway).
- **D5 Holder loses access → suspend, notify owners, owner takes over by a new authority.** **Recommended.** Alt: auto-transfer
  to an owner (a grant moves without anyone's act).
- **D6 Authority expiry**: an owner setting; default none; **Recommended preset 12 months** with a renewal reminder.
- **D7 Missed runs**: per-kind defaults of §6 (reports and routines latest only; recurring drafts each), owner-adjustable stale
  windows. **Recommended.**
- **D8 No back-firing** on save or resume; RECUR-1 offers past occurrences only as an explicit, counted choice. **Recommended.**
- **D9 Zone**: company calendar only, occurrence key = civil date, at most once a day. **Recommended.** Per-schedule zone and
  sub-daily rules wait for a tenant who needs them.
- **D10 Can the inbox carry a file? Not today** (0066 CHECK, FK to a discussion message; blobs PNG/JPEG/PDF). **Recommended:** a
  new inbox channel whose entry points at a stored delivery result (≤ 2 MiB, readable only by its recipient, re-checked live on
  open); CSV/XLSX are written on open from that result with the export receipt then. Retention an owner setting,
  Recommended 30 days, after which the derived copy is cleared (the business records are untouched; flag for the read: this
  is a derived-copy purge, not a business-data delete). Alt A: re-run live on open (not what was sent). Alt B: store file
  bytes as a blob (widens document types and the scanner path).
- **D11 Email** (after COMMS-1/CONNECT-1): **Recommended:** a link-only email ("Your Monday sales report is ready") with no data
  in it; attaching the file is an owner setting, off, available only after counsel answers below. ADR-0088's per-send approval
  covers outward mail; mail to a staff member's own sign-in address is still mail leaving the system.
- **D12 Scheduler switch**: unchanged. Off outside LOCAL_DEMO (ADR-0073 `:40-43`); turning it on for a pilot is the owner's
  ADR-0073 decision after sign-in item 1. Authority issue requires a passkey proof in signed-in mode. **Recommended.**
- **D13 SCHED-RUN-1**: keep its run queue; use `notice` for the due reminder; automatic posting waits for an owner money ruling.
  **Recommended.**
- **D14 One occurrence table** for RECUR-1 and S17 (`schedule_occurrences`). **Recommended.**
- **D15 ADR**: SCHED-3 lands an ADR-0073 amendment ("standing authority: a sessionless principal for a named person, live,
  scoped, revocable") and records that it generalises AI-EMPLOYEE S1's issuance. **Recommended.**

**LAWYER (before emailed reports or AI routines that email go live):** sending files that contain customer personal
information or staff data (pay, hours, performance-adjacent fields) to mailboxes — including staff members' own addresses,
which may be personal or hosted outside Canada — under PIPEDA and provincial privacy law: is a link-only email sufficient, may a
file be attached, what retention and consent apply, and do scheduled reports over staff fields need the staff notice that
AI-EMPLOYEE §9.1 gives for usage capture? **Accountant:** none (nothing here posts; recurring journals land as drafts).
