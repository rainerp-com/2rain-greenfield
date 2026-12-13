VERDICT: FIX
(The Fable reviewer returned this as its final report; the orchestrator transcribed it. Reviewed 0bdd18cbe against TRAIN-7 817a998dc. Findings 1, 2, 6 and 7 were reproduced on PostgreSQL.)

Blocking:
1. 0149_schedule_lifecycle.sql:121-127, :159-165, :236. A schedule that runs out on its own (until/count) is set to ended, and the claim then skips its expired leases and waiting rows as if the owner had ended it.
   A: 'each' with until = yesterday and 3 missed days: only the oldest fires, the other two are skipped as ended.
   B: a crash on the last occurrence is never reclaimed. Also the calendar branch at :236, and schedule_retry (:398) refusing forever.
   Fix: skip only when paused or owner-ended (an end action row or a marker); decide the suspended case; let a run-out schedule finish and retry. Add tests and a control.
2. schedules.ts:374-384 with 0149:423. Creating a schedule with no future occurrence fails with schedule.notActive (set_catch_up on an ended schedule rolls back the create). Fix: write the policy in schedule_save's insert, or exempt the creation call. Add a test.
3. Claimed invariants with surviving mutants:
   - the trigger pairing EXISTS (0149:68-73);
   - the retryStale check (:406-407) and the waiting-row stale skip (:159);
   - pause/end skipping waiting rows (:328-331, :343-346);
   - setCatchUp never called, and no other-company or other-tenant attempt;
   - schedule.recurrenceThrew untested;
   - the waiting-row guard (:152-154).
   One test each; controls for the trigger pairing and the stale-window retry.

Non-blocking:
4. Crash, then pause and resume inside the lease, then the lease expires: the occurrence runs twice. Mark the row on pause, or reword claim 1.
5. backlog wins over stale (:250-252): held rows become unrunnable. Test stale first.
6. scheduleMissedWords (schedule-work.ts:255-287) says "try again" when retries are used or the schedule is paused, and is silent for suspended, ended and beforeArmed.
7. schedule_history (0149:429-440) does not return actor_principal_id.
8. The not_listed count can be dropped with over 400 missed dates (:256).

Holds: no missed occurrence runs twice; paused and ended schedules do not fire (except item 4 and the declared in-flight finish); retry is bounded at 3 and visible.
Gates: schedule-lifecycle 14/14 ran; 39 control originals match once; the unit suite was not run (dependency mismatch).

## Orchestrator ruling (2026-12-11)
FIX, one round. Items 1-3 are blocking. Do items 4-8 in the same round. Every fix gets a test, and silent-harm fixes get an expected-red control. Then one confirm read.
(1) Use an explicit owner-ended marker. A schedule that runs out finishes and retries what it recorded. Suspended schedules behave like paused.
(4) Mark the claimed row on pause.
Not launched now (usage line). The next orchestrator charters SCHED-2b-FIX, based on packet/SCHED-2b.
