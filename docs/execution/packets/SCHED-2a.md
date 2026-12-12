# SCHED-2a — the shared scheduler's store: schedules, the once-per-civil-date occurrence, claim, lease and finish

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48844789712
Tier Critical (`db/migrations/**`, RLS, grants): migration **0141** (renumbered at merge), PG shard **64**. Stops: none.
Base `origin/packet/TRAIN-3` `5ea65f0f`; carries `packet/SCHED-1` at `b45a8b2d` (merged, never rebased; integrate SCHED-1 first or together).
Design: `docs/design-notes/SCHEDULER-SHARED.md` §3, §5, design read (amendments 1, 13, 16, 22-26). Review: `reviews/SCHED-2a-review.md`.
**Nothing runs unattended:** no host registers the work, no real kind exists, no authority or execution principal (SCHED-3a).

## Claims
1. `platform.schedules`, `schedule_revisions` (append-only), `schedule_occurrences`: tenant, environment, company on every row;
   composite FKs carry the company; forced RLS, no table grants; no delete/truncate; a finished occurrence and a schedule's
   tenant, company, kind and owner never change (triggers).
2. C1: one occurrence per (schedule, civil date) — PK `schedule_occurrences_once`, `ON CONFLICT DO NOTHING`.
3. C2: effect key `sha256(['schedule/v1', schedule, civil date, step])`, never lease or attempt. A handler that throws leaves its
   occurrence claimed; the lease (5 min) expires; the third expiry fails it `attempts.exhausted` and it never runs again.
4. Amendment 13: only the current lease token finishes. Claims (fresh and reclaim) bound to the trusted tenant and environment.
   S2: due-ness at `greatest(due_floor, least(injected, clock_timestamp()))`: a fast injected clock claims nothing early; a clock
   stepped back cannot re-open a decided instant (stored floor, 0059).
5. Amendment 16: TypeScript computes every key and instant; SQL stores them and checks only that keys increase. Toronto fold
   (2099-11-01 01:30 -> 05:30Z) and gap (2099-03-08 02:30 -> 07:00Z) stored exactly, on an injected save clock. Calendar versions
   reach SCHED-1's `calendarRecurrence` with `effectiveFrom` as an ISO string (0073 '-infinity' -> null in SQL); a company override
   is used; a Date is refused there `calendar.invalid` (-> `suspended: calendar`).
6. Armed at save (S2, D8): a first occurrence at or before the save's instant is refused `schedule.beforeArmed`; nothing at or
   before `armed_at` is claimed. An injected save clock pushes arming later, never earlier. No calendar -> `suspended: calendar`.
7. Company wall: save, revise, list and occurrences need a live membership, a live role and an active staff account; revoking
   any one refuses save and empties list and occurrences. Occurrences: owner only, own company, own tenant.
8. Amendment 22: a pass is bounded by count (<= 100) and monotonic time (5 s). A schedule whose advance throws or is refused is
   failed (`schedule.advanceFailed` + code) and suspended `recurrence` in its own savepoint (`schedule_step_past`); later schedules
   still run. A raising finish fails only its occurrence. A handler races the remaining budget on a real timer; a hung one is cut
   off (`schedule.handlerDeadline`, reported), its occurrence reclaimed later; booking-due work keeps polling.
   TRAIN-7: a refusal raised in SQL by `schedule_advance` is stepped past via its savepoint; the reclaim honours the floor.
9. Amendment 23: `scheduledWorkBanner` ("Schedules are saved but won't run until scheduled work is switched on.") whenever the
   scheduler is off or schedule work is unregistered (always, in SCHED-2a).

## Decisions (one line each)
- Not a workflow trigger (amendment 1): a schedule is tenant data acted on under live authority (SCHED-3a); 0070 keys per writer xid.
- SCHED-1 adapter: `scheduleRecurrenceFrom(fn, toInstant, fromInstant)` over `CalendarRecurrenceSignature<Instant>`, proven against
  the real `calendarRecurrence` (unit and PostgreSQL); PostgreSQL tests otherwise keep the daily stub (now ISO-strict like SCHED-1).
- Stepping past adds `suspended_reason 'recurrence'` (fix 3, ruling); the owner's next save re-arms it. 2b owns resume and retry.
- No design §5.2 advisory lock: `FOR UPDATE SKIP LOCKED` on schedule and occurrence plus the occurrence PK already give one claimer
  per schedule and per occurrence; a lock would add a serialization point and no guarantee (finding 10).
- Handler deadline = the pass's remaining budget (<= 5 s), far inside the 5-min lease, so a cut-off run is never reclaimed while
  the pass that cut it is alive.
- Runtime pool (amendment 22): `scheduleWorkRegistration(options)` is a function of the worker pool; no authority columns (2b, 3a).
- Missed occurrences fire one by one; 2b owns catch-up, pause, resume, end, retry, overlap; the backlog red is 2b's C12c.
- Schema snapshot regenerated on a C-locale cluster (CI is C); fresh-tenant replay snapshot regenerated identical.
- Adapter wording avoids SCHED-1's import guard text (`schedule-work.ts` names no SCHED-1 symbol; no SCHED-1 file edited).

## Controls (`test/evidence/SCHED-2a.expected-red.json`, 24; local run 24/24 killed and restored)
Round 1: `sched2a-c1-once` · `-c2-effect-key` · `-a13-token` · `-s2-due` · `-tenant-claim` · `-company-save` · `-company-list` ·
`-tenant-list`. Fix round: `-access-membership` (F1) · `-occurrences-owner`, `-occurrences-company` (F2) · `-step-past`,
`-finish-isolated` (F3) · `-s2-clamp`, `-s2-floor` (F4) · `-attempts` (F5) · `-save-clock` (F6, kills 2) · `-calendar-iso` (F7)
· `-handler-deadline` (F8) · `-tenant-fresh` (F9) · `-armed-save`, `-armed-claim` (F10).
TRAIN-7 (confirm 15): `-advance-savepoint` (ROLLBACK TO SAVEPOINT deleted) · `-s2-floor-reclaim` (reclaim line).

## Gates (local, Node 22.23.5, PostgreSQL 16 via the sandbox recipe)
- typecheck, eslint, prettier: green. `test:unit` 1575/1575 (calendar-recurrence and schedule-work inside).
- `test/postgres/schedule-store.test.ts` 21/21 in ~6 s locally; tag estimate 90 s unchanged (shard 64: 360 of 480).
- `node scripts/regen-shared.mjs` (CLASSIFIED 700 -> 709); expected-red validate OK; schema snapshot +1 function, +1 CHECK value.
- Full CI: not run (rides a train). No PR.

## Test it yourself
1. `node --import tsx --test test/unit/schedule-work.test.ts` (seconds): bounds, a hung handler cut off, a raising finish isolated.
2. With PostgreSQL: `node --import tsx --test test/postgres/schedule-store.test.ts` (~1 min): a day never fires twice, a crash is
   not repeated, a stale worker cannot finish, nothing fires early, lost access is refused, a bad schedule blocks nothing.

## Filed
- SCHED-3a registers the worker (beside `registerBookingDueWork`) with SCHED-1's recurrence and the authority.
- SCHED-2b: per-pass bound is per tenant scope order; a large tenant first can use the whole budget (fairness owed).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SCHED-2a","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"1ec83a4ca407df213236119dee7a71d5a076892e","changedPaths":["db/migrations/0143_schedule_store.sql","db/schema.snapshot.json","package.json","packages/canonical-model/src/calendar-recurrence.ts","packages/canonical-model/src/index.ts","packages/postgres-provider/src/schedules.ts","packages/runtime/src/schedule-work.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/SCHED-1.expected-red.json","test/evidence/SCHED-2a.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/schedule-test-kind.ts","test/postgres/schedule-store.test.ts","test/unit/calendar-recurrence.test.ts","test/unit/schedule-work.test.ts"],"symbols":[{"path":"packages/runtime/src/schedule-work.ts","name":"runSchedulePass"},{"path":"packages/runtime/src/schedule-work.ts","name":"scheduleIdempotencyKey"},{"path":"packages/runtime/src/schedule-work.ts","name":"scheduleRecurrenceFrom"},{"path":"packages/runtime/src/schedule-work.ts","name":"scheduledWorkBanner"},{"path":"packages/runtime/src/schedule-work.ts","name":"ScheduleHandlerDeadline"},{"path":"packages/postgres-provider/src/schedules.ts","name":"postgresScheduleWorkPort"},{"path":"packages/postgres-provider/src/schedules.ts","name":"scheduleWorkRegistration"},{"path":"packages/postgres-provider/src/schedules.ts","name":"PostgresSchedules"}]}
```
