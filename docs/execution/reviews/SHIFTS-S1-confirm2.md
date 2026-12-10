VERDICT: FIX (1 item; it is older than fix round 2 and was missed by the earlier reads, mine included)
  1. A worker record id can exist in two companies, and 0138 looks a worker up by record id alone. A record
     created in a second company with an existing worker's id takes over that worker's schedules: no
     one-schedule-per-person check runs, and the schedule can be read from the other company. Details in
     section 2. Not proven by execution; proven by reading up to one open question, stated there.
  Also before merge, record only: R1, R2 (section 2).
The three items of the previous confirm read are otherwise fixed as asked (item 2: PARTLY, because of 1).

Plain summary for the owner:
- The three problems found last time are fixed as asked: an ended or cancelled schedule must have an end date, restoring an archived worker record cannot give a person two schedules, and ending a schedule that has not started keeps the end date you give.
- One older gap remains and should be closed before this lands, because this file cannot be changed afterwards: the same worker record number can exist in two companies, and the schedule code does not tell them apart.
- Someone who knows such a number and may create worker records in another company could attach that worker's schedule to a new record there. It needs inside knowledge, but it crosses the company wall.
- The packet record also needs a small paperwork correction (two changed files not listed, one unfinished line).

Packet SHIFTS-S1, tip d7a1d697f (code tip 2caebab40; the two commits after it change only the record).
Fix round 2 code commits after 90a5af337: 5b9f606f9 (0138, module-runtime-interpreter.ts, new
work-schedule-guard.ts, tests, controls), af66d8ff3 (snapshot), aa319b990 (test), ebaceb26f (0138: the two
CHECKs get names; snapshot, controls, test), 2caebab40 (control pin).
Read-only: nothing executed, no pnpm, no database, no checkout. Read: the 0138 diff and the changed
functions at tip (both tables, schedule_person_other, require_schedule_person_free, schedule_apply in
full); work-schedule-guard.ts; prepareMutationOnClient and its callers, the operation input parser, the
record-company authorization before it; the three new tests; the expected-red file in full; the
control-pin diff; the record's Fix round 1 and 2 sections.
Also read for FIX 1: the primary-key rule in packages/compiler/src/storage.ts, insertRecord,
readRecordCompany, record-creation-occurrences.ts.
Not read: the schema snapshot diff; restore paths outside module-runtime-interpreter.ts (repository-wide
search was not available to me in this session; in that file setArchiveState has two callers, both behind
prepareMutationOnClient); record-import-*.ts; lock_current_policy_epoch's lock mode.
CI: not consulted (gh was not available). I take run 48549870092 green at 2caebab40 from the brief. The
record names no controls (evidence.yml) run for round 2 - see RECORD below.

=====================================================================
1. PREVIOUS ITEMS
=====================================================================

Item 1 - CHECK passes on NULL end date: CLOSED.
  5b9f606f9 + ebaceb26f, db/migrations/0138_work_schedules.sql, both tables:
    CONSTRAINT work_schedule_revisions_last_day / work_schedule_heads_last_day CHECK (CASE state
      WHEN 'withdrawn' THEN effective_to IS NOT NULL AND effective_to = effective_from
      WHEN 'ended'     THEN effective_to IS NOT NULL AND effective_to > effective_from
      ELSE effective_to IS NULL OR effective_to > effective_from END)
  With effective_to NULL the two arms are now FALSE (not NULL), so the row is refused. No legal state
  violates it: Set writes 'active' with NULL or the next schedule's start (strictly later than the new
  start); End writes 'ended' with last_day+1 where last_day >= start; withdraw writes end = start. Nothing
  writes 'active' over an ended or withdrawn row.

Item 2 - ruling 6b only at Set: PARTLY. The three paths I named are closed or do not exist; one more path
  (a create that reuses a record id, FIX 1 in section 2) is not checked.
  5b9f606f9: 0138 (schedule_person_other shared by Set and the guard; require_schedule_person_free),
  packages/postgres-provider/src/work-schedule-guard.ts, module-runtime-interpreter.ts
  (prepareMutationOnClient).
  c. Restore: enforced. Every restore I found goes through prepareMutationOnClient (the only writer of the
     archive flag in the interpreter is setArchiveState, reached after it). The guard runs after the
     record's company is read and the actor authorized for it, inside the write's transaction. Tested
     through the real gateway (refused, then allowed once the other is withdrawn), and raced.
  a, b. Change or fill the Person on an existing record: NOT REACHABLE today, so my previous finding
     overstated these two. Person is a declared relation, and the update parser gives every update
     relations = {} (only create carries relations). The guard accepts the relations a write names, so a
     future relink path is covered in SQL; the TypeScript arm for it (update with relations) is dead code
     today and is tested only by calling the SQL function directly. The record says this openly.
  Can a path bypass it?
  - Set and restore both check under the same advisory lock ('schedule-person:' + tenant + environment +
    person).
  - Two Sets on two records of one person: both take the person lock before the check; the second's check
    is a new statement after the lock is granted, so under read committed (both functions refuse any other
    isolation level) it sees the first's committed row. Same for restore against Set, and restore against
    restore (the restore's un-archive is in the transaction that holds the lock).
  - The person a Set uses is read under FOR SHARE on its own record; the guard reads it under FOR UPDATE on
    the same row, so a Set and a write on the same record cannot interleave either.
  - Clearing the Person: nothing to check.
  - Create with a Person: NOT checked, and a new record is not always without schedules - see FIX 1.
  Still true, by design and already noted last time: only types with an active Set schedule operation in
  the pinned release are looked at; a different target entity is a different "person".

Item 3 - End on a not-started schedule: CLOSED.
  5b9f606f9, 0138 endSchedule: IF head.effective_from > today AND last_day < head.effective_from THEN
  withdraw; otherwise it ends normally with the given last day. Test "Fix 3" covers both sides (set from
  1 Apr, End 30 Apr on 3 Mar gives 1 Apr - 30 Apr 'ended'; a last day before the start withdraws). The
  Decision line in the record is corrected.

=====================================================================
2. NEW DEFECTS
=====================================================================

FIX 1 (not introduced by round 2; in 0138 since round 0). Record ids are not unique across companies.
  What I read:
  - packages/compiler/src/storage.ts: a company-owned type's primary key is (tenant_id, environment_id,
    legal_entity_id, record_id). The same record_id can be stored once per company.
  - module-runtime-interpreter.ts: a create takes recordId from the client and inserts it as given;
    readRecordCompany is written for "when the ID is reused" across companies. So reuse is a state the
    platform expects, not an accident.
  - 0138: work_schedule_heads, revisions, exceptions and the worker lock are keyed by (worker_entity_id,
    worker_record_id), no company. schedule_apply, schedule_for_record, schedule_windows and the new guard
    read the record row with "WHERE tenant_id, environment_id, record_id" and a plain INTO, which silently
    takes one of several rows (schedule_apply even catches too_many_rows, but a non-STRICT INTO never
    raises it). schedule_person_other and My shifts join every row with that id to the same heads.
  What follows:
  - 6b bypass: Technician T1 (company A, Person Ann) has a schedule. A lead in company B creates a
    Technician with recordId = T1's id and Person = Bea, who already has a schedule on another record over
    the same dates. No check runs on create. Bea now has two overlapping schedules.
  - Read across companies: Bea's My shifts lists Ann's schedule; a reader holding See shifts and record
    read in company B may be answered for it, depending on which row the plain INTO returns.
  - Wrong-company permission: Set/End on that id check Manage in whichever company's row comes back.
  What it needs: knowing a worker record id of another company (ids are in page addresses; a person who
  worked in both companies has them) and the create permission for that type in the second company.
  Open question I could not settle by reading: whether something outside the files I read refuses a create
  whose id is already used in another company for the same type. I found no such refusal in insertRecord or
  recordCreations.
  Fix, either:
  a. show the refusal that makes the id unique per type across companies, with a test (then nothing in
     0138 changes and this item is closed); or
  b. in 0138, make every record-row read by id refuse when more than one row has that id (Set/End/changes,
     the two reads, the guard: endpointUnavailable / readRefused), and add a test that creates the second
     row and shows Set, the Shifts list, the windows labels and My shifts all refuse or stay empty.
     Running the guard on a create that names a relation (TypeScript only) closes the 6b half as well.

Nothing else blocking. Fix round 2 itself adds no blocking defect.

Checked and clean (apart from FIX 1):
- Tenant isolation: require_schedule_person_free takes tenant and environment from the trusted session
  settings, never from the caller. schedule_person_other takes them as arguments but is revoked from
  PUBLIC with no grant, so only the two definer callers reach it. Every dynamic identifier is checked
  against the name pattern and quoted with %I.
- Reads of someone else's schedule through the new code: Set still strips overlapFrom/overlapTo before
  the refusal leaves SQL, so Set returns exactly what it did in round 1. The guard returns the overlapping
  dates clipped to the record's own schedule; any tenant caller may already read bare intervals (A11), so
  no new date is exposed. No pattern or label leaves SQL.
- Definer without permission check: require_schedule_person_free has none, on purpose (same shape as
  require_record_archivable): it is granted only to north_star_module_runtime and called after the
  gateway's permission check and the record-company authorization. It writes nothing.
- Lock order: Set takes key lock -> record row (share) -> policy epoch -> worker row -> person lock. The
  guard takes record row -> person lock, and never the key lock or the worker row. The key lock is only
  shared by two taps of one request, which take the same order. The check itself reads other records
  without row locks. I found no cycle between the person lock and the key lock.

Low notes (none blocks; a function can be replaced by a later migration, but 0138 is open for FIX 1 anyway):
 L1. The restore refusal names the person. The name is read in definer SQL from the linked record's table
     (first column whose field id ends in "_name") with no check that the viewer may read that record.
     Round 1 was careful to name the other record only under the viewer's grants; this is looser. Reach is
     narrow: the actor is already authorized to restore that worker record, and the name is that record's
     own Person. Suggest: show the name only when the viewer can read the person, else "This person"
     (the sentence already has that fallback).
 L2. The guard checks the isolation level before it checks whether the type has Shifts at all, and it is
     called on every restore of every record type. A restore run in a non-read-committed transaction would
     now fail with a raw 'schedule.requiresReadCommitted' even for a type without Shifts. The full run is
     green, so no such caller exists today. Suggest testing "no Shifts on this type -> return" first.
 L3. The guard takes FOR UPDATE on the record row where the writer holds FOR NO KEY UPDATE. Harmless on a
     restore; stronger than needed.

RECORD (record-only commit, before merge):
 R1. The record-claim block still has head 0570d5967 and its changedPaths lack
     packages/postgres-provider/src/module-runtime-interpreter.ts and the new
     packages/postgres-provider/src/work-schedule-guard.ts.
 R2. Fix round 2 ends with "Gates: ... see the lines below" and no lines follow; no controls run is cited
     for round 2. The Controls section still says "(16)" while round 2 says 20.
 R3. Claim 4 still says only "ended schedules keep their dates" (withdrawn not mentioned; noted last time).

=====================================================================
3. CONTROLS (4 new, 20 in all)
=====================================================================

By reading; I could not see a controls run for this round.
- schedule-revisions-last-day: the mutation restores the old CHECK on revisions; the test's first insert
  (withdrawn, NULL) then succeeds -> "stored in the revisions". Real. The test matches SQLSTATE 23514 and
  the constraint's own name, so another constraint failing cannot make it pass.
- schedule-heads-last-day: real, with one nuance. With the old CHECK back the insert passes the CHECK and
  then fails the foreign key to revisions (23503), which the test does not accept as 'check_violation', so
  it goes red on the declared assertion. The cause is the removed guard, but the message "was stored in
  the heads" is not literally what happened.
- schedule-person-guard: "    IF other IS NOT NULL THEN" exists once (Set's line is "other_detail", deeper
  indent). Mutated, the guard always returns NULL and the test goes red at its first assertion, the
  declared one. It does not cover the TypeScript call in prepareMutationOnClient; removing that call would
  be caught by the test's restore case, not by a control.
- schedule-end-not-started: mutated back to the round-1 condition, End 30 Apr on a schedule from 1 Apr is
  withdrawn and the test goes red on "a not-started schedule with a last day after its start was
  withdrawn". Real.
- schedule-one-per-person was re-anchored on "IF other_detail IS NOT NULL THEN" and its claim now says it
  is Set's check. Correct.
- The pin: CLASSIFIED 696 -> 698 and the two CHECK controls listed by hand as inline CREATE TABLE
  constraints, each with its reason. Consistent with 20 entries.
- No test or control covers FIX 1 (two rows with one record id).

## Orchestrator ruling (2026-12-10 20:00Z)
FIX 1 folded, Critical: first try (a): find a refusal that makes a record id unique per type across companies; if one exists, cite it and add a PostgreSQL test proving a second-company create with the same id is refused (0138 unchanged). If none exists, do (b): in 0138 every record-row read by id refuses when more than one row has that id (Set/End/changes, schedule_for_record, schedule_windows, the guard, My shifts: endpointUnavailable / readRefused), plus a test creating the second row showing Set, the Shifts list, windows labels and My shifts refuse or stay empty, plus a declared expected-red control; and run require_schedule_person_free on a create that names the worker relation (closes the 6b half). Fold L1 (name the person only when the viewer can read the person record, else "This person") and the record items R1/R2. A confirm read of fix round 3 runs before landing.
