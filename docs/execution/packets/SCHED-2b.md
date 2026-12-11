# SCHED-2b — a schedule can be paused, resumed and ended; missed runs catch up once, by policy; a failed run can be retried

Status: BUILT (gates green locally; full CI rides a train)
CI tier: full (pending)
Tier Critical (`db/migrations/**`, definers, RLS): migration **0149** (next free on the base; the train renumbers), PG shard **68**.
Base `origin/packet/TRAIN-7` `817a998d` (carries SCHED-1, SCHED-2a, SCHED-4a). Stops: none.
Design: `docs/design-notes/SCHEDULER-SHARED.md` §5-§6 (`origin/packet/SCHEDULER-SHARED-DESIGN`), design read amendments 14, 15,
24, 31 and C11, C12a-c; SCHED-2a confirm item 13 (ruling: step past only on a refusal). Owner D2/D3 yes is SCHED-3a's, not used here.
**Still nothing runs unattended:** no host registers the work and the only kind is the test-only one (amendment 25).

## Claims
1. Pause: a paused schedule's next occurrence is never claimed; what waited ('due') is skipped `paused` at once; a lease that
   expires after the pause is skipped with the schedule's state, never run again. A paused schedule is not revised
   (`schedule.paused`: resume first, so no paused date is dropped unrecorded).
2. C11 resume: armed again at the resume instant; every date from the stored next key that fell before it is recorded
   `skipped: paused` (or `suspended`) and never fires; the next is the first after the resume. Resume is allowed from
   paused, or suspended for its rule or calendar (holder/authority/release suspensions are SCHED-3b's).
3. End: final; nothing claimed, never resumed, saved or ended again; waiting occurrences skipped `ended`.
4. Catch-up (design §6): the claim returns its decision instant; TypeScript lists every date after the claimed key due by
   then (newest 400 listed, older counted) and the next; SQL checks keys increase, each is due and after arming, then:
   C12a `latestOnly` fires only the last (others `superseded`); C12b `each` fires all within the bound, oldest first;
   amendment 15 `each` fires at most `backlog_limit` (Recommended 3) newest and holds the rest `backlog` for a person;
   `stale_after` skips a too-late one `stale`. Every missed date is one row with its reason; `scheduleMissedWords` says it.
5. C12c: a past start is armed at the first occurrence after the save; the store refuses an earlier one (2a, layered).
6. Amendment 31: one occurrence at a time per schedule: the next waits while one is claimed or waiting.
7. Amendment 14: `failed` stays terminal for the worker; the owner's `schedule_retry` moves a failed (or `backlog`) row
   back to `due` under the SAME key, at most 3 times, active schedule only, within its stale window; each retry is an
   append-only `schedule_actions` row holding the outcome it replaced (`schedule_history`). The trigger permits that one
   move only with its action row. The effect key is (schedule, date, step), so a retry finds its effect.
8. Confirm item 13: only a refusal (`ScheduleRefusal`, or a `schedule.*` P0001 from a definer) steps a schedule past; a
   lock or statement timeout, lost connection or serialization failure re-raises and the claim rolls back untouched.
   Whatever the pure recurrence throws is a refusal (`schedule.recurrenceThrew`). The code is kept on the schedule
   (`suspended_code`) even when the date already had an occurrence.
9. Company wall: pause, resume, end, retry, catch-up setting and history: the owner, live member, own company and tenant.

## Decisions (one line each)
- Policy stored per schedule (`catch_up`, `stale_after`, `backlog_limit`), set from the kind at creation; a kind named without a policy is `latestOnly`, no stale window, bound 3. The owner changes it via `setCatchUp` (the screen is SCHED-5).
- Amendment 15: the bound fires the NEWEST missed occurrences (the latest month's draft exists); older ones wait as `backlog`, which a person runs through the same retry action.
- Amendment 14: chose "failed is terminal; retry is a recorded action on the same key", not a second attempt table.
- Retries bounded at 3 per occurrence; each retry gets a fresh three-lease budget (`attempts` reset).
- In-flight run at pause: it finishes and is recorded `done`; only a reclaim is refused.
- `schedule_claim_due` and `schedule_advance` replaced in 0149 (DROP and CREATE: new return/arguments); SCHED-2a's 8 claim controls now point at 0149, where the live definition is (live-target gate), unchanged otherwise.
- `schedule_actions` names no FK onto the occurrence key (SCHED-2a's C1 control widens that key); the trigger binds a retry to its row.
- End has no control of its own: two layers (state and null next) each stop it; its test stays.

## Controls (`test/evidence/SCHED-2b.expected-red.json`, 15; run on the pushed commit, 15/15 red and restored)
`paused-fresh` · `c11-resume` · `paused-reclaim` · `c12a-latest` · `c12b-each` · `a15-bound` · `c12c-past-start` · `stale` ·
`a31-overlap` · `a14-retry-key` · `retry-bound` · `item13-transient` · `item13-code` · `wall-own` · `wall-history`.

## Gates (local, Node 22.23.5, PostgreSQL 16 via the sandbox recipe)
- typecheck, eslint, prettier: green. `test:unit` **1834/1834** (schedule-work 16, +5 here). `check:language-coverage` PASS.
- `test/postgres/schedule-lifecycle.test.ts` 14/14 (~3 s locally; tag 60 s on shard 68: 300 -> 360 of 480);
  `schedule-store` 21/21 and `schedule-inbox` 14/14 unchanged and green.
- Controls on the pushed commit: SCHED-2b 15/15, SCHED-2a 24/24 (8 repointed to 0149), SCHED-4a 19/19; all restored.
- `node scripts/regen-shared.mjs`: CLASSIFIED 827 -> 839, tables 250 -> 251. Schema snapshot regenerated on a C-locale
  cluster (`check:schema` PASS, 149 migrations); fresh-tenant replay snapshot regenerated, identical.
- Full CI: not run (rides a train). No PR. Local unit runs need full git history (`git fetch --unshallow`).

## Test it yourself
1. `node --import tsx --test test/unit/schedule-work.test.ts` (seconds): missed runs are listed in order, a long gap is
   capped, a timeout is never treated as a refusal, the sentences a person reads.
2. With the sandbox PostgreSQL: `node --import tsx --test test/postgres/schedule-lifecycle.test.ts` (~5 s): pause and
   nothing happens; resume and the paused days stay skipped; seven missed reports send one; twelve missed drafts make
   three and wait for you on the other nine; a failed run retried three times never doubles its effect; a fourth is refused.
3. `node test/helpers/expected-red.mjs run --manifest test/evidence/SCHED-2b.expected-red.json`: fifteen reds, restored.

## Filed
- SCHED-3a registers the worker; SCHED-5 shows `scheduleMissedWords`, history, retry and the catch-up setting.
- Fairness across tenants in one pass (2a filed) still open.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SCHED-2b","base":"817a998dc42143eebd709e5e78ba1d12f778139a","head":"caf0bd3e3c74edec98793c2d4e49d3ee34368700","changedPaths":["db/migrations/0149_schedule_lifecycle.sql","db/schema.snapshot.json","docs/execution/packets/SCHED-2b.md","packages/postgres-provider/src/schedules.ts","packages/runtime/src/schedule-work.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/SCHED-2a.expected-red.json","test/evidence/SCHED-2b.expected-red.json","test/postgres/schedule-lifecycle.test.ts","test/unit/schedule-work.test.ts"],"symbols":[{"path":"packages/runtime/src/schedule-work.ts","name":"scheduleCatchUp"},{"path":"packages/runtime/src/schedule-work.ts","name":"scheduleOccurrencesThrough"},{"path":"packages/runtime/src/schedule-work.ts","name":"isScheduleRefusal"},{"path":"packages/runtime/src/schedule-work.ts","name":"scheduleKindPolicy"},{"path":"packages/runtime/src/schedule-work.ts","name":"scheduleMissedWords"},{"path":"packages/postgres-provider/src/schedules.ts","name":"PostgresSchedules"},{"path":"packages/postgres-provider/src/schedules.ts","name":"postgresScheduleWorkPort"}]}
```
