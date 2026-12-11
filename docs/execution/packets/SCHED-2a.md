# SCHED-2a — the shared scheduler's store: schedules, the once-per-civil-date occurrence, claim, lease and finish

Status: BUILT (review owed; full CI rides a train)
CI tier: full (pending)
Tier Critical (`db/migrations/**`, RLS, grants): migration **0141** (renumbered at merge), PG shard **64**. Stops: none.
Base `origin/packet/TRAIN-3` `5ea65f0f`. Design: `docs/design-notes/SCHEDULER-SHARED.md` §3, §5 and its design read
(amendments 1, 13, 16, 22-26; orchestrator ruling 2026-12-11) on `origin/packet/SCHEDULER-SHARED-DESIGN`.
**Nothing runs unattended:** no host registers the work, no real kind exists, no authority or execution principal (SCHED-3a).

## Claims
1. `platform.schedules`, `schedule_revisions` (append-only), `schedule_occurrences`: tenant, environment and company on every
   row; composite FKs carry the company; forced RLS, no table grants; no delete or truncate path; a finished occurrence and a
   schedule's tenant, company, kind and owner never change (triggers).
2. C1: one occurrence per (schedule, civil date) — PK `schedule_occurrences_once`, inserted `ON CONFLICT DO NOTHING`; a re-saved
   wall time later on a fired day advances the schedule and adds nothing.
3. C2: an effect key is `sha256(['schedule/v1', schedule, civil date, step])`, never the lease or attempt, so a reclaim after a
   crash finds its effect. A handler that throws leaves its occurrence claimed; the lease (5 min) expires; the third expiry fails it.
4. Amendment 13: the lease carries a token; only the current token finishes. Claims are bound to the trusted tenant and
   environment, reclaims included. S2: due-ness is decided at `greatest(due_floor, least(injected clock, clock_timestamp()))` —
   an injected clock can hold a claim back, never push it forward; the decided instant is stored as a floor (0059 pattern).
5. Amendment 16: TypeScript computes every key and instant (§2.1 signature); SQL stores them, checks only that keys increase
   (`schedule_advance` compare-and-set) and never re-derives wall time. Stored values equal the TS values at the Toronto fold
   (2027-11-07 01:30 -> 05:30Z) and gap (2027-03-14 02:30 -> 07:00Z), read under another session zone.
6. Armed at save (S2, D8): the first occurrence is strictly after the save's transaction instant; no backlog from a past
   `start`. No company calendar -> saved `suspended: calendar`. An unknown kind fails its occurrence `kind.unknown`, visibly.
7. Company wall: save, revise, list and occurrences need the session principal's live membership in the company (active staff
   account); a schedule is revised only by its owner, in its own company, at the expected revision.
8. Amendment 22: a pass is bounded by count (<= 100) and monotonic time (default 5 s); a scope's or a handler's failure is
   collected and the rest still run; booking-due work keeps polling beside a slow or throwing schedule pass.
9. Amendment 23: `scheduledWorkBanner` says "Schedules are saved but won't run until scheduled work is switched on." whenever
   the scheduler is off or schedule work is unregistered (always, in SCHED-2a); a saved schedule creates nothing without a pass.

## Decisions (one line each)
- Not a workflow trigger (amendment 1): workflow authority is the approver's grants captured at activation and release-pinned
  (`workflow-gateway.ts:155-207`); a schedule is tenant data acted on under live authority (SCHED-3a). 0070's occurrences are
  keyed per writer transaction (`writer_xid`, request), not per (schedule, civil date). Carried into the D15 ADR text by SCHED-3a.
- SCHED-1 dependency: only the §2.1 signature, as `CalendarRecurrenceSignature<Instant>` + `scheduleRecurrenceFrom(fn, toInstant,
  fromInstant)`. Assumed: `occurrences` are keys after `after` with instant <= `through`, ascending, <= `limit`; `next` is the
  first not returned; `CalendarVersion` accepts {calendarId, version, effectiveFrom (null = -infinity), timeZone,
  businessDayBoundary, weekStart}. Tests use a daily stub over `localWallInstant`; SCHED-1's function replaces it at registration.
- Runtime pool (amendment 22): `scheduleWorkRegistration(options)` is a function of the worker pool, as `startWorkflowScheduler`
  takes; a kind needing the runtime pool gets it in its own closure when the host builds the kind list.
- No `authority_id`, automation principal, `dependency_digest`, `calendar_version`, catch-up or stale columns (amendment 25; 2b, 3a).
- Missed occurrences in 2a fire one by one (`each`-like, the next computed after the claimed key); 2b owns catch-up, pause,
  resume, end, retry and the overlap rule. `failed` is terminal here; amendment 14's fix is 2b's.
- Schema snapshot regenerated on a C-locale cluster (an en_US cluster swaps two `attest_booking_approval` overloads; CI is C).
- The fresh-tenant replay snapshot regenerated identical (platform tables only; no release lineage change).

## Controls (`test/evidence/SCHED-2a.expected-red.json`, 8; local run 8/8 killed and restored)
`sched2a-c1-once` (PK widened -> second occurrence) · `-c2-effect-key` (key takes the attempt -> second effect) · `-a13-token`
(finish ignores token -> stale claimer finishes) · `-s2-due` (+1 s -> claimed early) · `-tenant-claim` (reclaim loop unbound
-> another tenant's occurrence returned) · `-company-save` (no membership check -> saved in another company) ·
`-company-list` (list unbound by company) · `-tenant-list` (list unbound by tenant, same principal and company ids).

## Gates (local, Node 22.23.5, PostgreSQL 16.15 via the sandbox recipe)
- typecheck, eslint, prettier: green. `test:unit` 1550/1550 (rental-customize-discovery inside, under its unchanged 90 s).
- `test/postgres/schedule-store.test.ts` 11/11 in ~3 s locally; tag estimate 90 s (shard 64: 270 -> 360 of 480).
- `node scripts/regen-shared.mjs` (hygiene, reachability, package scripts, CLASSIFIED 693 -> 700, table count +3).
- Preflight 13/14: `lock-observability` red on the unchanged base too (this sandbox runs as root, so a read-only lease
  file is writable); `repository-hygiene` "matrix lock ... bounded deadline" red the same way. Not this packet; CI runs unprivileged.
- Full CI: not run (rides a train). No PR.

## Test it yourself
1. `node --import tsx --test test/unit/schedule-work.test.ts` (seconds): a pass stops at 100 or at its time budget; a crash
   in one schedule does not stop the next; booking-due work keeps running; the "won't run" banner shows.
2. With PostgreSQL: `node --import tsx --test test/postgres/schedule-store.test.ts` (~1 min): a day never fires twice, a
   crash is not repeated, a stale worker cannot finish, nothing fires a second early, tenants and companies never mix.

## Filed
- SCHED-3a registers the worker (composition-root, beside `registerBookingDueWork`) with SCHED-1's recurrence and the authority.
- SCHED-2b: per-pass bound is per tenant scope order; a large tenant first in order can use the whole budget (fairness owed).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SCHED-2a","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"7bebff934f3dedd749785e51bc9b6da1ec2e4339","changedPaths":["db/migrations/0141_schedule_store.sql","db/schema.snapshot.json","package.json","packages/postgres-provider/src/schedules.ts","packages/runtime/src/schedule-work.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/SCHED-2a.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/schedule-test-kind.ts","test/postgres/schedule-store.test.ts","test/unit/schedule-work.test.ts"],"symbols":[{"path":"packages/runtime/src/schedule-work.ts","name":"runSchedulePass"},{"path":"packages/runtime/src/schedule-work.ts","name":"scheduleIdempotencyKey"},{"path":"packages/runtime/src/schedule-work.ts","name":"scheduleRecurrenceFrom"},{"path":"packages/runtime/src/schedule-work.ts","name":"scheduledWorkBanner"},{"path":"packages/postgres-provider/src/schedules.ts","name":"postgresScheduleWorkPort"},{"path":"packages/postgres-provider/src/schedules.ts","name":"scheduleWorkRegistration"},{"path":"packages/postgres-provider/src/schedules.ts","name":"PostgresSchedules"}]}
```
