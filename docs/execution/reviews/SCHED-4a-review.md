VERDICT: FIX

Read: origin/packet/SCHED-4a d426901e5 against origin/packet/TRAIN-3 ecbee4cc0 (8 files), via git archive. AGENTS.md
(sections 4-6), the record, design note f6ad86b2 (sections 3-5, 7, D10/D11), the design read with amendments 4, 21, 26,
the orchestrator ruling and the owner addendum, 0066 in full, personal-inbox-controls.ts, expected-red.mjs matcher.
Nothing executed (no PostgreSQL run, no controls run); findings 1-2 are from reading SQL semantics.
Money arithmetic: none in this packet (no amounts stored or computed). Owner ruling (robot account, creator's current
rights): nothing here acts for a holder; the write is worker-role only and gated on the recipient's live rights. No conflict.
Fixes 1, 3, 4, 5 are small (one SQL line, tests, controls); 2 is a decision to take before this migration lands.

1. db/migrations/0141_schedule_inbox_channel.sql:18-21 — the CHECK does not require template or subject_kind; claim 1
   ("requires every schedule column") is false. `subject_kind IN (...)`, `template ~ ...` and `length(template)<=64`
   yield NULL on a NULL input; the schedule branch becomes NULL, the discussion branch false, and a CHECK that
   evaluates to NULL passes. Example: INSERT ... channel='schedule/v1', schedule_id, occurrence_key, subject_id set,
   reasons='{scheduled}', template NULL, subject_kind NULL is accepted. Through deliver_schedule_inbox_entry a NULL
   template is stopped only by accident (the row compare at :64-66 is NULL, so it raises inbox.occurrenceConflict, the
   wrong refusal); a NULL kind is stopped by readable() falling through. Fix: add `subject_kind IS NOT NULL AND
   template IS NOT NULL` to the schedule branch; add a test inserting each NULL and a control removing the guard.

2. db/migrations/0141_schedule_inbox_channel.sql:23-24, :62-66 — the once-key (schedule, occurrence, recipient) cannot
   carry what the design needs on one occurrence. Design 4.3: a recipient who lost access is withheld and "the holder
   notified"; amendment 32: suspension and missed-run notices go to owners through this same channel. Example: Maria
   holds a Monday report schedule and is a recipient. RB-10 delivers her 'delivery' entry for 2027-01-04; Sam is
   withheld; the notice to Maria for the same schedule and date hits the unique key with another subject and raises
   inbox.occurrenceConflict, aborting the worker transaction. Fix now, while the index is new: key on (…, schedule,
   occurrence, recipient, subject_kind) and keep the conflict check per kind; or state in the record that SCHED-4b must
   change this key (a second Critical migration) — the record's Decisions line presents it as settled.

3. test/evidence/SCHED-4a.expected-red.json — silent-harm claims with a test but no control:
   a. Fan-out cap (0141:56-58, claim 3; test :265-302). Removing the RAISE lets a 26th recipient through; no control.
      Add: replace `>=25 THEN` body with a no-op, kill "fan-out per occurrence is bounded at 25 recipients" (the
      assert.rejects at test:292 needs a message string so the kill has a declared reason).
   b. Free text refused (0141:21, claim 1; test :331-338). Drop the regex and "Your pay is 3,200" is stored. Add a
      control on the regex line, kill "discussion entries keep their shape…" with 'free text was accepted as a template'.
   c. Never twice (claim 2; test :148-150). K5 covers only a swapped subject. Nothing declared reds when a replay makes
      a second row. A text mutation is awkward (ON CONFLICT needs the index); say so in the record or add a control
      that drops the index and ON CONFLICT clause together, killing the count()==1 assert (give it a message).
   d. Schedule row carrying a thread (test :321-329) and K6 are the only shape controls; fine once 1 and 3b are added.

4. test/postgres/schedule-inbox.test.ts — parts of claims 3 and 5 have no test at all:
   a. "worker role only" / runtime-only reads (0141:126-128): no assertion that north_star_runtime is refused
      deliver_schedule_inbox_entry or that the worker is refused the page/mark functions. Example regression: a later
      GRANT to runtime lets any signed-in session plant entries. Add two permission-denied asserts.
   b. Tenant/environment isolation (design S9): one tenant only. Add a second tenant with the same company and
      recipient UUIDs and assert page, entry, count return nothing there.
   c. Cursor (0141:74-80, :86), page size 25, and the 100 -> "99+" cap (personal-inbox.ts scheduledUnread): never
      exercised; `before` is never passed. Add one paged read over 26+ entries and a 100-entry count.
   d. Mark after losing the subject (0141:114): only the other-person case is tested (:212-215). Add: hide the subject,
      markScheduled returns false and read_at stays NULL.
   e. Company scope is asserted only against an empty company (:216-220, east has no rows and Maria no membership).
      Give Maria membership and an entry in east and assert west's page does not list it.

5. db/migrations/0141_schedule_inbox_channel.sql:74-80, :86 — a cursor entry that was archived or became unreadable
   ends paging silently. Example: Maria has 30 entries, reads page 1, archives its last entry, asks for the next page
   with before=that id: cursor_entry is empty, `entry_number < NULL`, zero rows; five older entries are unreachable
   until she reloads from the top. Copied from 0066:174-180, so it is a pattern defect, but new here. Fix: resolve the
   cursor by owner and id only (tenant, env, company, recipient, channel, entry_id); the row is her own, nothing leaks.

6. db/migrations/0141_schedule_inbox_channel.sql:53 vs record claim 2 — "a replay returns delivered on the same row" is
   not always true. Example: entry delivered, the worker's lease expires, Maria loses the report, the handler re-runs:
   the call returns 'withheld' although her row exists (hidden by the live read). A consumer that stores the outcome
   (RB-10 schedule_deliveries) would flip delivered -> withheld on retry. Fix: reword claim 2, or check for the
   existing row before the readable test and return 'delivered' for it; add the case to the test either way.

7. docs/execution/packets/SCHED-4a.md claim 1 — "No text, figure or field value can be stored" overstates 0141:21. The
   pattern admits any `word.Word` up to 64 letters, e.g. `maria.isBeingLetGo`; the closed sentence list lives only in
   personal-inbox.ts (SCHEDULE_TEMPLATES) and unknown codes render the generic sentence. No digits, so no figures.
   Fix: reword to "no digits, spaces or punctuation; unknown codes show a generic sentence", or CHECK a closed list.

Checked and found as claimed: amendment 4 check (COMMS-1 has slice 1 only on this base); 0066 functions untouched and
their 14 runtime controls unaffected by the dropped CHECK/NOT NULLs; discussion reader filters via='staffDiscussion/v1';
advisory lock precedes the count under read committed; grants and REVOKEs; snapshot carries the constraint, index and
functions; shard arithmetic (postgres-3 474+8=482 > 480; postgres-64 270+8=278); CLASSIFIED +6 matches six controls;
K1-K6 mutations target live text and their declared messages match the asserts (not re-run here). Scope: no extras.

For the owner
No money, stock or booking is touched, and nobody can see another person's scheduled inbox line; the build is sound but one database rule is looser than the record says and several promises have no proof test yet.
One design point should be settled before this lands: as built, a person cannot get both their report line and a "someone was skipped" notice for the same run, which the scheduler design expects.

## Orchestrator ruling (2026-12-11)
FIX: all seven findings. (1) The CHECK requires every schedule column (NOT NULL inside the CHECK). (2) Follow design 4.3 and amendment 32: the once-key includes the entry kind, so a holder notice and a delivery entry for the same run both land. (3)-(4) the missing controls and tests. (5) Keyset paging that survives an archived or missing cursor entry; fix the same pattern in 0066 only if it is in this packet's files, otherwise file it. (6) A replay returns the stored outcome; access is checked at read, never by rewriting the outcome. (7) The closed sentence list is enforced in SQL too, or the claim is narrowed. Reviewer: Fable 5.2.
