VERDICT: LAND
  No blocking item. One condition before merge, which the record already states is still owed:
  full CI and the 24 controls have NOT run on the round-3 code (tip c2e6ed5ef); the integration train
  must show both green. Round 3 was only run locally (work-schedule file 18/18, its own 4 controls).
  Notes N1-N6 below are for the record or a later packet; none needs 0138 changed.

Plain summary for the owner:
- The gap from last time is closed: a worker record number that exists in two companies can no longer be created, and if one ever exists anyway, every schedule screen and command refuses it instead of mixing the two.
- The fix does not add the company to the schedule's key; it refuses the duplicate. That is safe (it fails closed), but a duplicated number can never have shifts.
- The four smaller items (name shown only to people allowed to see the person, two paperwork corrections, one ordering fix) are done.
- The complete automated test run has not yet been done on this last change; it must pass on the integration train before this is merged.

Packet SHIFTS-S1, tip b6beac798 (code tip c2e6ed5ef). Fix round 3 = 14ce1e06e..b6beac798:
36cd15854 (0138, module-runtime-interpreter.ts, work-schedule-guard.ts), f72293ad9 (tests; one more 0138
line), e6a4935d3 (controls), c2e6ed5ef (snapshot), d867abde2 / d140a56b3 / b6beac798 (record).
Read-only: nothing executed, no pnpm, no database, no checkout. CI not consulted.
Read in full: the round-3 patches; 0138 at tip (tables, schedule_person_other, the guard, schedule_apply's
lookup and handlers, schedule_view / shifts / merged, the three definer reads); prepareMutationOnClient,
readRecordCompany, insertRecord and all three of its callers; work-schedule-guard.ts; the two new tests;
the four control entries; 0123 / 0125 (staff link); compileAccountLinkTarget; Customize's work-schedule.ts;
the test world and fixture; the record's Fix round 3 section and record-claim.
Searched, not read in full: record-import-*, record-writer-transaction, docgen executor, linked-step-runner,
record-state-move, workflow-execution, billing-generate, serving-gateways (no direct insert into a module
table found; import commits through the gateway). Other provider files were not searched.

=====================================================================
1. PREVIOUS ITEMS
=====================================================================

FIX 1 - worker record id stored in two companies: CLOSED.
  36cd15854: db/migrations/0141_work_schedules.sql, packages/postgres-provider/src/module-runtime-interpreter.ts,
  packages/postgres-provider/src/work-schedule-guard.ts. Test f72293ad9 (test/postgres/work-schedule.test.ts).
  Direct answer to "is company always part of the key": NO, and it still is not. Heads, revisions,
  exceptions, the worker lock row and the person lock are keyed (tenant, environment, entity, record id) or
  (tenant, environment, person id). Round 3 took option (b): every lookup now requires the id to be stored
  exactly once, and the create that would make a second row is refused. Function by function:
  - schedule_apply (Set, End, Add change, Remove change): INTO STRICT. Two rows -> too_many_rows -> outer
    handler -> schedule.endpointUnavailable. This is before the permission check, the receipt replay and
    every write, so no command acts on, or is authorized by, the wrong company's row. Set's person is read
    from that single row under FOR SHARE.
  - require_schedule_person_free (restore, create, update naming a relation): takes a new advisory lock on
    (tenant, environment, entity, record id), then locks and COUNTS every row with the id. More than 1 (or
    more than 0 on a create) -> 'schedule.recordIdShared' -> WORK_SCHEDULE_RECORD_ID_SHARED. Counted, never
    one picked. The archived rows count too.
  - schedule_for_record: count must be 1, else readRefused, before any permission is evaluated.
  - schedule_windows: more than 1 -> readRefused. Labels additionally need count = 1 (present).
  - schedule_my_shifts: a record whose id is stored more than once is left out.
  - schedule_person_other: NOT changed; it still joins rows to heads by id alone. In the residual
    duplicate state (N2) this can only refuse a Set that would otherwise pass. It cannot attach anything.
  - schedule_view / schedule_shifts / schedule_merged: internal, revoked from PUBLIC, reached only after
    the counts above.
  Write path: insertRecord has three callers (main write, template/raised lines, the line path at ~1591);
  all three run prepareMutationOnClient first, inside withModuleRuntimeRole, so the guard (granted to
  north_star_module_runtime only) runs on every create. No statement changes a row's company.
  Concurrency:
  - Two creates of one id in two companies: both take the record-id advisory lock (transaction scope); the
    second's count is a new statement after the first commits, so under read committed (enforced for a type
    with Shifts) it counts the first and is refused.
  - Concurrent Sets on two records of one person: unchanged from round 2 - both take the person lock before
    the check. A Set on a duplicated id never reaches the lock (STRICT fails first).
  - Guard against Set on the same record: guard FOR UPDATE, Set FOR SHARE on the same row.
  - The person lock has no company and no entity in its key. That is sound: the Person link must target the
    account-link target, and the compiler (compileAccountLinkTarget) refuses any account-link target that
    is not tenant-shared, so a person id is stored once per tenant. The record does not say this (N5).
  "6b on create": a new record has no schedules, so once id reuse is refused there is nothing left to
  check. Closed with FIX 1.

R1 - record-claim head and paths: CLOSED. d140a56b3, docs/execution/packets/SHIFTS-S1.md. Head is
  c2e6ed5ef (code tip); module-runtime-interpreter.ts, work-schedule-guard.ts and the confirm-2 review file
  are listed. Compared with the packet's commits: nothing missing (record-display-name.ts was added and
  removed again inside the packet).

R2 - unfinished gates line, controls count: CLOSED. d867abde2 + b6beac798, same file. Round 2's line now
  names the CI run and says openly that no controls run was recorded for round 2's four controls. Controls
  section says 24. See the condition under the verdict.

L1 - the refusal named a person without a read check: CLOSED. 36cd15854, 0138 (the guard); test f72293ad9
  "Fix round 3 / L1". The name is returned only when the person row is stored once and the actor holds the
  permission of an active plain get query on the person type. Otherwise "This person". No control pins it.

L2 - isolation check before the "has Shifts" check: CLOSED. 36cd15854, 0138: the guard returns for a type
  without Shifts before anything else.

L3 (FOR UPDATE where NO KEY UPDATE would do): unchanged, and it now locks every row with the id, including
  another company's, for the moment before the refusal. Harmless.

=====================================================================
2. NEW DEFECTS
=====================================================================

None blocking. Checked:
- Tenant / company isolation: tenant and environment come from the trusted settings in every changed
  function. All new dynamic SQL uses %I for names checked against the name pattern; the two new %s take
  one of two constant strings. Argument counts match the format strings. No row of another company is
  returned by any path: the duplicate state refuses or is left out.
- Definer without its permission check: the guard still has none, by design (module runtime only, after the
  gateway's checks); it writes nothing. What it returns grew by one fact: a create now tells its caller
  that the id is already stored somewhere in the tenant. An id is a random uuid; negligible.
- Grants: the guard's new five-argument signature is revoked from PUBLIC and granted to
  north_star_module_runtime only; the four-argument one no longer exists (0138 is edited in place). The
  snapshot shows exactly that. Nothing else was granted.
- Lock ordering: the new record-id advisory lock is taken only in the guard, after the writer's own row and
  before the other rows and the person lock. Set takes rows -> policy epoch -> worker row -> person lock and
  never the record-id lock. A create takes record-id lock -> person lock and holds no worker row. I found
  no pair of paths that takes two of these in opposite order.
- CHECKs: round 3 changes no table and no constraint.

Notes (none blocks; all can be handled without touching 0138):
 N1. The guard is now called on EVERY create of EVERY record type (each line, each template line, each
     imported row). For a type without Shifts it returns at once, but only after reading the pinned
     operation catalog in SQL. This is one extra round trip and catalog scan per created row. The pinned
     catalog is already in the TypeScript view; skipping the call there for a type without a Shifts block
     is a later TypeScript-only change. This wider reach is also why the full run matters (verdict).
 N2. Fail-closed, but permanent: an id that is already stored twice when its type first gets Shifts (or
     created while a release had no Shifts on the type) can never have a schedule. Set answers the bare
     schedule.endpointUnavailable, not a plain sentence, and there is no repair path. Needs a deliberate
     duplicate id to arise. Worth one line in the record.
 N3. Wrong wording in two cases: creating a tenant-shared worker (Crew member) with an id that exists, or
     creating an id again in the SAME company, now answers "already used in another company" instead of the
     ordinary duplicate refusal. Message text lives in work-schedule-guard.ts.
 N4. L1 is stricter than the app's own read rule. The person type is always tenant-shared, so the guard
     asks for the read permission tenant-wide (company NULL); a manager who is a member of one company
     only gets "This person" even where the app lets them open that person. Safe side. The company-owned
     branch of that query is dead code for the same reason.
 N5. Record: add that the person key is tenant-wide because the compiler requires a tenant-shared account-
     link target, and that FIX 1 was closed by refusal, not by adding the company to the key.
 N6. `creating` defaults to false. A future caller that forgets it on a create would allow one existing
     row. Today there is one caller and it passes it. Also, the guard's two early "RETURN NULL" exits
     (entity or worker relation missing from the storage projection) come before the duplicate count; the
     compiler guarantees both exist for a type with Shifts.

=====================================================================
3. THE FOUR NEW CONTROLS (24 in all)
=====================================================================

By reading; the record says all four were reproduced red and restored locally. All four are real
discriminators. Each `original` occurs exactly once in 0138 at tip, and no mutation removes a bound
parameter (three do not touch a query; the fourth changes "=1" to ">=1" and keeps $1, $2, $3).
- schedule-record-id-strict (STRICT removed): the lookup then takes one of the two rows. If it is the
  worker's own company the change is written; if it is the other company the answer is notPermitted.
  Neither is endpointUnavailable, so the test goes red on its first command with the declared message.
- schedule-create-id-shared ("> 1" for every write): the create in the second company counts one row,
  passes, and the row is inserted. Red on "a worker record id of another company was created again".
  This is the control that pins the create half; it covers the SQL, not the TypeScript call (removing
  `kind === 'createRecordEffect'` in prepareMutationOnClient is caught by the same test, not by a control).
- schedule-windows-id-shared ("AND false"): the windows then answer with bare intervals. Red on the
  declared message. What this line protects is only the bare intervals: labels were already withheld,
  because the reader test needs the count to be exactly 1.
- schedule-my-shifts-id-shared (">=1"): the duplicated record is listed again. Red on the declared
  message. It is shown from the first worker's own sign-in, not from the second company's person; the
  predicate is the same for both.
Not pinned by a control (tests only): schedule_for_record's refusal (its new "n <> 1" line repeats what
"count = 1" already decides, so no mutation of it could go red), the L1 name gate, and the TypeScript call
on create. CLASSIFIED 698 -> 702 matches four new entries.

## Orchestrator ruling (2026-12-11)

LAND. Rides the next integration train (TRAIN-4); merge only after that train's full CI is green and the 24 controls run on the round-3 code. Notes N1-N6 go to the record or a later packet; 0138 unchanged.
