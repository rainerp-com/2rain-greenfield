VERDICT: MERGE
Read: origin/packet/SCHED-2a dc0b352c (code tip 1ec83a4c; the last commit is the record only) against a11db7f8; the first review and
ruling; SCHED-1's confirm and ruling; 0141, schedules.ts, schedule-work.ts, both test files, the helper, the manifest, the record.
Run in an archived tree with node directly (the scheduler-config import cut out: local zod is older than the pin): the unit file
11/11; the two TypeScript controls applied by hand, each reds exactly its declared test with its declared message. PostgreSQL: read only.
Paths: sql = db/migrations/0141_schedule_store.sql; prov, work = schedules.ts, schedule-work.ts; pg, unit = the two test files.
FIXED, CHECKED
1. F1 lost access: pg:640-694 revokes membership, role and staff account in turn; each arm checks save, list and occurrences. One control (membership, sql:130).
2. F2 occurrence read: pg:696-726 calls the real definer as owner, colleague, owner-through-another-company and same ids in
   another tenant; two controls (owner term, company term at sql:217), each reaching a different assertion.
3. F3 (blocking) one bad schedule no longer blocks the rest: prov:112-145 savepoint, sql:328-344 schedule_step_past (trusted tenant
   and environment, worker grant only, needs the row still active on the claimed key, stores a code and never free text, prov:176-180).
   pg:728-770 poison + later schedule: the later one fires, the poison is suspended 'recurrence' and its occurrence failed with
   the code. finish is inside its own try (work:327-331); unit:264-288; control run here.
4. F4 clock: pg:772-781 fast clock claims nothing (control on sql:252); pg:783-800 stepped-back clock (control on sql:288).
5. F5 third expiry: pg:802-823 six passes, ends failed / attempts 3 / attempts.exhausted / 3 runs; control sql:267.
6. F6 DST test: prov:243-250, :270-271 injected save clock (can only push arming later); pg:526-568 uses 2099 dates.
7. F7 (blocking) calendar dates: prov:43-55 the store sends an ISO string; '-infinity' becomes null in SQL (nullif, prov:55) before
   toISOString() can see it (SCHED-1 note 9a: done). pg:825-870 a company override reaches the real calendarRecurrence and
   decides the time (Berlin 08:00 -> 06:00Z); unit:331-386. The record's Decisions line is corrected.
8. F8 hung handler: work:235-248, :312-320 a real timer; unit:290-329 a never-settling handler, booking work keeps polling;
   control run here. No unhandled rejection path (the race keeps a handler on the cut-off promise; the timer is cleared).
9. F9 pg:366-414 now holds a fresh due row and a reclaimable one; control on the fresh-claim tenant term (sql:287).
10. F10 pg:872-902 both arming guards, a control each (sql:170, :288); no-advisory-lock and 2b backlog recorded (record:40-45).
NO NEW SILENT HARM FOUND
11. Nothing registers the work or a real kind (grep of apps/ and packages/: only prov itself), so no job runs at all, with any
    rights; the new definer cannot reach another tenant or company. "Creator's current rights only" is still SCHED-3a's to enforce.
NOTES, NOT BLOCKING
12. SCHED-1 ruling note 10 is NOT done, it was sidestepped. test/unit/calendar-recurrence.test.ts is unchanged since b45a8b2d:
    the guard (:980-1002) still reds on a type-only CalendarVersion import and still misses namespace, default-plus-named and
    require() forms. SCHED-2a passes it only because it imports nothing: work:21-33 is its own copy of the type (record:47).
    Drift is caught only by typecheck of the two tests that pass calendarRecurrence to the adapter. Owed before SCHED-3a imports it.
13. prov:132-145 steps past on ANY throw inside the savepoint. No statement or lock timeout is set on the worker transaction
    today, so in practice only a bad rule reaches it; but if a timeout is ever set, one slow moment would fail that day's run
    unrun and suspend a healthy schedule until its owner saves it again. Tell SCHED-2b (resume/retry): step past only on
    refusal codes. When the civil date already had an occurrence (token null, sql:338) the reason code is stored nowhere.
14. Handler deadline, for SCHED-3a (not in the record's Filed list): the cut-off handler is not cancelled (no abort signal) and
    keeps running; its occurrence carries no mark until the third expiry, then reads attempts.exhausted, not handlerDeadline
    (the supervisor's reportFailure takes no detail). A healthy job slower than what is left of the 5 s pass (work:312, which
    can be near 0 ms late in a pass) can never be recorded done: it runs three times and shows failed although its work happened.
15. Test gaps, low: the step-past test throws in TypeScript only; a refusal raised by schedule_advance (the arm that needs the
    ROLLBACK TO SAVEPOINT, prov:133) is unproven: deleting just that line stays green. The floor control covers sql:288 only,
    not the reclaim line sql:262.
16. Counts are real: 22 manifest entries (8 + 14); 19 PG tests; 11 unit tests; CLASSIFIED 700 -> 709 = the 9 new controls that
    target the migration; 1575 = SCHED-1's 1564 + these 11; snapshot +1 function (worker and owner EXECUTE only) and +1 CHECK
    value; record 72 lines; record-claim head 1ec83a4c. CI tier is "pending full" with no run named: not queue-eligible yet.
COULD NOT VERIFY
The 19 PostgreSQL tests and the 12 PostgreSQL-side controls (read only; each mutation reaches its named assertion by reading);
typecheck (tsx checks no types), eslint, prettier, regen-shared, the full unit suite, expected-red.mjs itself, full CI.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read: F1-F10 fixed. Item 12 belongs to SCHED-1's own file. A short SCHED-1 lane widens the import guard (namespace, default-plus-named and require() forms) and allows a type-only CalendarVersion import; SCHED-2a then drops its copied type at integration. Handed on: (13) to SCHED-2b, so step-past fires only on a refusal and never on a transient error; (14) to SCHED-3a, so a cut-off handler is cancelled, the occurrence gets a deadline mark, and a pass budget never fails work that completed; (15) the integrator adds the schedule_advance refusal test and the reclaim-line control. Landing is HELD until the owner agrees that a Fable confirm read is enough for Critical permission packets (Mythos unavailable until Dec 15).
