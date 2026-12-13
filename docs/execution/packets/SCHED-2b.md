# SCHED-2b — finish recorded runs, stop paused work and retain retry history

Status: Astra confirmed blockers 1–3 at 3fdb554e1. Integrated CI passed. Queue pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49055672147
Critical (PostgreSQL definers and RLS). Base TRAIN-7 817a998dc, fix base b27ff03c9. Migration 0162 in TRAIN-11, originally 0149 on its own branch.
The train renumbers migrations and checks the combined shard load. No host registers unattended work in this slice.
Design in SCHEDULER-SHARED §5–6, amendments 14, 15, 24 and 31. Fix ruling in [SCHED-2b-review](../reviews/SCHED-2b-review.md).

## What the owner gets

1. When the last date passes, the schedule still finishes its recorded runs. Its last lease can be recovered after a crash.
   The owner can retry a failed or held occurrence. An explicit end stops future claims and retries, even after run-out.
2. A new rule whose dates have all passed stores its initial catch-up settings and starts with zero runs.
   The save and policy update share the create transaction. An ended schedule still refuses edits.
3. Pause and end skip waiting dates immediately. A running holder may finish. If it crashes after a pause, even a
   quick resume cannot revive its lease. Calendar suspension also skips the dates on the advance that discovered it.
4. Resume arms after the resume instant. Paused or suspended dates passed since the last key stay skipped.
   An owner must resume a paused schedule before editing it. A past start never fires a backlog on first save.
5. Catch-up fires only the newest date for `latestOnly`. For `each`, it runs the newest dates within the limit
   (default 3), oldest first, and holds earlier ones. A stale date is skipped even if outside that limit.
6. Waiting dates run one at a time, oldest first. The worker checks staleness again at claim.
7. Only the owner in the company can retry a failed or held date, within the stale window and up to three times.
   The trigger requires a matching action for each retry. The row and effect key stay the same.
8. Worker refusals suspend the schedule with a reason. A pure recurrence exception stores `schedule.recurrenceThrew`.
   A transient database error instead rolls the claim back so the worker can try again.
9. The owner can change catch-up settings and read the history in their company. Each human action identifies the
   actor. The worker alone records an overflow count without a human actor. It counts dates older than the 400
   listed after the cursor even if the first key already existed. A retry cannot erase this count.
10. Missed-run summaries explain every skip reason. They make no retry or successful-delivery promise from history alone.

## Gates

- Node 22.22.2, Docker PostgreSQL pinned by the repository. Schedule lifecycle 29/29, store 21/21, inbox 14/14.
- Scheduler unit tests 16/16. Live migration control checks 13/13. Focused Prettier and ESLint green.
- `regen-shared` refreshed CLASSIFIED to 852. Schema regenerated from 149 migrations and checked independently.
- 28/28 SCHED-2b mutations killed the named test and restored on 69deb6eff. All 2,205 control originals resolved.
- TypeScript passed at dd54fc224 after correcting two pre-existing fixture type errors. Scheduler units passed again.
- Full unit, other packets' controls, fresh-tenant replay and full CI remain for the train on this amendment.

## Test it yourself

1. `node --import tsx --test test/unit/schedule-work.test.ts` checks the wording and the backlog calendar.
2. With Docker, `node --import tsx --test test/postgres/schedule-lifecycle.test.ts` exercises the complete lifecycle.
   Look for the final-date crash, quick resume, existing first key and all-past schedule tests.
3. `node test/helpers/expected-red.mjs run --manifest test/evidence/SCHED-2b.expected-red.json sched2b-run-out`
   proves an older run-out bug fails and the runner restores the migration.

## Filed

- SCHED-3a registers the worker. SCHED-5 displays history and actions. Fairness across tenants remains open.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SCHED-2b","base":"817a998dc42143eebd709e5e78ba1d12f778139a","head":"dd54fc224faf8aaead5e0461af8e8fffde338872","changedPaths":["db/migrations/0149_schedule_lifecycle.sql","db/schema.snapshot.json","docs/execution/packets/SCHED-2b.md","docs/execution/reviews/SCHED-2b-review.md","packages/postgres-provider/src/schedules.ts","packages/runtime/src/schedule-work.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/SCHED-2a.expected-red.json","test/evidence/SCHED-2b.expected-red.json","test/postgres/schedule-lifecycle.test.ts","test/unit/schedule-work.test.ts"],"symbols":[{"path":"packages/runtime/src/schedule-work.ts","name":"scheduleCatchUp"},{"path":"packages/runtime/src/schedule-work.ts","name":"scheduleOccurrencesThrough"},{"path":"packages/runtime/src/schedule-work.ts","name":"isScheduleRefusal"},{"path":"packages/runtime/src/schedule-work.ts","name":"scheduleKindPolicy"},{"path":"packages/runtime/src/schedule-work.ts","name":"scheduleMissedWords"},{"path":"packages/postgres-provider/src/schedules.ts","name":"PostgresSchedules"},{"path":"packages/postgres-provider/src/schedules.ts","name":"postgresScheduleWorkPort"}]}
```
