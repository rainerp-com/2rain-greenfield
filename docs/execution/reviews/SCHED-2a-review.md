VERDICT: FIX

Reviewed: origin/packet/SCHED-2a 741b6c38a (code tip 7bebff934) against merge-base 5ea65f0f (origin/packet/TRAIN-3 is now
ecbee4cc0: one commit ahead, touching only docs/execution/packets/TRAIN-3.md). Read in full: AGENTS.md §1-§6, the packet record, design note SCHEDULER-SHARED.md, its design
read with the orchestrator ruling and owner addendum, all 14 changed files, the snapshot's privilege/trigger rows for the new
objects, and origin/packet/SCHED-1 01570dbbb calendar-recurrence.ts (to test the record's "Assumed" list).
NOT executed: the archived tree has no node_modules; the one attempt to run test/unit/schedule-work.test.ts with node
directly against the live checkout's modules died in an unrelated import (zod `exactOptional` missing, read-model-dependencies.ts:66),
so no test, control or PostgreSQL run was observed here. Every statement below is from reading. The 8 listed controls read as
real reds (each mutation reaches the named assertion); 11/11 and 8/8 are the lane's figures, unverified.
No money arithmetic exists in this packet. No authority, principal or real kind was added and no host registers the work
(grep of apps/ and packages/: only schedules.ts), so the owner ruling's "creator's current rights" is not yet enforced by
anything here; it is SCHED-3a's. Scope is inside the packet. Table ACLs in db/schema.snapshot.json: owner only; function
grants exactly as the migration states.
Gates cited, read for plausibility only: shard 64 is 270 + 90 = 360 of 480 per the two file headers; CLASSIFIED 693 -> 700
matches the seven migration-targeted control entries (the eighth targets TypeScript); table count 241 -> 244 matches three
tables; record is 75 lines. Full CI has not run and the record says so.

FINDINGS

1. "Live membership / active staff account" (claim 7) has no test and no control.
   db/migrations/0141_schedule_store.sql:130 (`s.status = 'active' AND m.revoked_at IS NULL AND r.revoked_at IS NULL`);
   test/postgres/schedule-store.test.ts:383-491.
   Every company-wall test uses a principal who never had a membership in the other company. None revokes a membership,
   revokes a role, or deactivates the staff account. Failing example: delete `AND m.revoked_at IS NULL` (or
   `s.status = 'active'`) from line 130: a person removed from the company yesterday still saves, revises and lists
   schedules there, and all 11 tests stay green. This is the one predicate in the packet that the owner ruling
   ("only their current rights; stops when they lose access") will be built on in SCHED-3a.
   Fix: one test with three arms (membership revoked_at set, role revoked_at set, staff status not active), each asserting
   `schedule.unavailable` on save and an empty list for a schedule saved while the membership was live; one control that
   drops `m.revoked_at IS NULL`.

2. The occurrence read is never called by any test (claim 7, "occurrences").
   0141:209-219 (`platform.schedule_occurrence_list`, granted to north_star_runtime at :341);
   packages/postgres-provider/src/schedules.ts:279-307 (`PostgresSchedules.occurrences`).
   The test file's `w.occurrences` is an admin SELECT (schedule-store.test.ts:158-169); the definer and the service method
   have zero callers. Failing examples, each with all tests green: (a) remove `s.owner_principal_id` from the row comparison at
   0141:217: any member of the company reads another person's occurrence outcomes there (kind refs: record ids, run ids,
   delivery counts once kinds exist). (b) replace `o.company_id` by `c`, as the company-list control does for the list:
   the owner term still binds, so the exposure is narrower: a person removed from company B but still in company A
   reads their old B schedule's outcomes by passing A's id.
   Fix: test owner, non-owner in the same company, other company (tenant-wide member), other tenant with the same principal
   and company ids; one control on the owner or company term.

3. One schedule whose advance throws starves every other schedule in its tenant, forever (claim 8 "the rest still run").
   schedules.ts:86-116 (claim limit 1, then `decideNext` and `schedule_advance` in the same transaction);
   packages/runtime/src/schedule-work.ts:95-100, :115-116 (throws), :268-295 (the throw leaves the scope);
   0141:289 (`ORDER BY s.next_due_at, s.schedule_id LIMIT ...`).
   A throw inside the claim transaction rolls back the occurrence insert, the floor and the advance, so the schedule is
   exactly as due as before and is still the earliest. Each later pass selects the same row first, throws again, and never
   reaches any schedule due after it. Failing example: tenant T has schedule A (rule saved before SCHED-1 tightens its
   schema, or saved by a direct `schedule_save` call such as the test's own `'{}'` rule at schedule-store.test.ts:391) due
   08:00 and schedule B due 09:00. At 08:00 `scheduleNextFrom` throws `schedule.recurrenceInvalid` (or the adapter throws
   "did not advance", or `schedule_advance` raises `advanceRefused`). B never fires; nothing is recorded on A or B; the
   only signal is `reportFailure()` once a second. The unit test at schedule-work.test.ts:105 covers a claim that throws
   for a whole scope and a handler that throws, not a schedule that throws inside its claim.
   Same family, smaller: a `finish` that raises (`schedule.finishInvalid` for a state outside the three, or the 4 KiB
   outcome CHECK at 0141:58) is outside the handler try (schedule-work.ts:290) and ends that scope's pass.
   Fix: take the throwing schedule out of the queue in its own transaction (savepoint around decideNext/advance; on a
   refusal or throw, suspend the schedule with a recorded reason and keep the occurrence visible as failed), and put the
   `finish` call inside a per-occurrence try. Test: A poison + B due later in one scope -> B fires, A is visibly not
   active. A new suspended_reason value is a schema change; if that is 2b's, say so in the record and remove "the rest
   still run" for this case.

4. The forward clock clamp and the stored floor (claim 4, S2) are untested; the S2 control covers only the `+1 s` predicate.
   0141:252 (`least(coalesce(requested_at, clock_timestamp()), clock_timestamp())`), :262, :264, :288, :290 (`greatest(due_floor, now_)`).
   Every pass in both test files injects a clock at or before the real one (schedule-store.test.ts:192, :268-298, :347).
   Failing example: change line 252 to `coalesce(requested_at, clock_timestamp())`: a host whose clock runs an hour fast
   claims a schedule an hour before its due instant; all tests green. Likewise drop `greatest(s.due_floor, ...)`: green.
   Fix: test "a clock injected one hour ahead claims nothing that is due in 30 minutes" with a control replacing `least`;
   test "after a decision at T, a clock stepped back to T-10 min still reclaims a lease that expired at T-5 min" (or
   whichever floor behaviour is intended) with a control dropping the floor.

5. "The third expiry fails it" (claim 3) is never reached by a test.
   0141:267-272. No test drives an occurrence past attempts 2 (schedule-store.test.ts:287-306 stops at `['done', 2]`);
   `attempts.exhausted` appears in no test. Failing example: change `r.attempts >= 3` to `>= 30` or delete the branch:
   a handler that always crashes is re-run every 5 minutes indefinitely instead of failing visibly; all tests green.
   Fix: one test with an always-throwing kind over four passes (dueAt, +6, +12, +18 min: the claim and three expiries) asserting state `failed`, attempts 3, outcome
   `{reason:'attempts.exhausted'}`, and a second later pass that returns nothing for it.

6. The DST parity test stops passing on 2027-03-14 (about three months from now).
   schedule-store.test.ts:493-526. `save` arms at the real transaction clock (schedules.ts:213-228) and the test asserts
   `next_key` equals the fixed dates 2027-03-14 and 2027-11-07. Failing example: run CI on 2027-03-15: the first
   occurrence after "now" for `{at:'02:30', start:'2027-03-14'}` is 2027-03-15, so `[next_key, next_due_at]` no longer
   equals `['2027-03-14', '2027-03-14T07:00:00.000Z']`; every train goes red on a test nobody touched.
   Fix: use fold and gap dates far ahead under the same rule (Toronto: gap 2099-03-08 02:30 -> 07:00Z, fold 2099-11-01
   01:30 -> 05:30Z), or give `PostgresSchedules` an injectable armed instant for tests.

7. The record's SCHED-1 assumption is wrong on one field, so "SCHED-1's function replaces it at registration" is not true as written.
   schedule-work.ts:21-29 (`effectiveFrom: Date | null`), :75-102 (`scheduleRecurrenceFrom` converts `through` and `dueAt`
   but passes `calendar` through untouched); schedules.ts:43-54. SCHED-1 (origin/packet/SCHED-1 01570dbbb,
   packages/canonical-model/src/calendar-recurrence.ts:108-116, :176-192) declares `effectiveFrom: string | null` and
   answers `calendar.undeclared` for anything that is not an ISO string. Failing example: a company with its own calendar
   override (effective_from is a real timestamp, so a `Date` here): with SCHED-1's function plugged in behind a cast, every
   save lands `suspended: calendar` and every advance suspends the schedule; without a cast it should not typecheck
   (tsconfig is `strict`; tsc not run here).
   Only the tenant default's first version (null) works. The test stub accepts a Date (schedule-test-kind.ts:42), so
   nothing here notices.
   Fix: add a calendar mapper to `scheduleRecurrenceFrom` (or carry `effectiveFrom` as an ISO string from SQL), and add a
   unit case with a non-null `effectiveFrom`. Correct the record's Decisions line.

8. Claim 8's "booking-due work keeps polling beside a slow ... schedule pass" holds only for a pass that is slow in total.
   schedule-work.ts:264-267 (the budget is checked between occurrences only), :284 (`await kind.run(...)` with no deadline);
   packages/postgres-provider/src/worker-scheduler.ts:15-21 (workers run one after another);
   schedule-work.test.ts:167-209 (the "slow" handler advances a fake clock and returns at once).
   Failing example: a handler awaits a query on a locked row for ten minutes: booking-due and inbox work do not poll for
   ten minutes, and with a handler that never settles, never. The test cannot see this. No live effect in 2a (nothing is
   registered); it becomes real the moment SCHED-3a registers a kind.
   Fix: either a per-handler deadline (race against the remaining budget; the occurrence stays claimed and is reclaimed
   under the same key), with a test using a handler that never resolves; or narrow the claim and file the handler
   deadline as a named SCHED-3a entry condition in "Filed".

9. Low. The tenant-wall test's comment claims more than it checks.
   schedule-store.test.ts:366 ("fresh or reclaimable"); 0141:287. B's schedule has already advanced to tomorrow when A
   claims, so only the reclaim loop (line 262, the control's target) is exercised. Unbinding line 287 reds nothing; the
   composite FK at 0141:60-61 would turn a cross-tenant fresh claim into an error rather than a leak, which is why this is
   low. Fix: leave a second B schedule due and unclaimed before A's claim, or correct the comment.

10. Low. Two guards for claim 6 are not exercised, and one design deviation is unrecorded.
   0141:170 (`schedule.beforeArmed`) and :288 (`next_due_at > armed_at`): the tests step around both by rewriting
   `armed_at` as admin (schedule-store.test.ts:195, :241). The design read gives the backlog red to SCHED-2b (C12c), so
   say so in the record rather than leave claim 6 reading as proven end to end.
   Design §5.2 names a per-scope advisory lock for the claimer; the migration has none. `FOR UPDATE SKIP LOCKED` plus the
   occurrence primary key does give one claimer per schedule and per occurrence, so this is a record line ("no advisory
   lock; why"), not a code change.

FOR THE OWNER
Nothing in this piece can run on its own yet, and I found no way for one company or one customer account to see another's schedules; but several of its safety promises (a person who lost access is refused, nothing fires early on a fast clock, a job that keeps crashing stops after three tries) are written in the code with no test that would notice if they broke, and one bad schedule can silently block every other schedule in the same business.
Send it back for one more pass: add the missing tests and controls, stop a bad schedule from blocking the rest, and fix a test that will start failing by itself in March 2027.

## Orchestrator ruling (2026-12-11)
FIX: all ten findings. (3) Blocking: a schedule whose advance throws is recorded as failed and stepped past in its own savepoint, so it never blocks later schedules in the scope; test and control. (7) Blocking: the adapter hands SCHED-1 an ISO date string; SCHED-1's fix round makes a Date refuse as calendar-invalid, so merge packet/SCHED-1's tip when it moves (never rebase) and prove the adapter against it. (8) Each handler gets a real deadline; a hung handler is cut off and recorded, not left to stall the other polls; test with a real timer. (6) The DST test uses an injected clock, never the real one. (1),(2),(4),(5),(9) the missing tests and controls. (10) Either add the design 5.2 advisory lock or record the deviation with its reason. Reviewer: Fable 5.2.
