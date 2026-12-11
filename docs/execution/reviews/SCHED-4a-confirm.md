VERDICT: MERGE

Read: origin/packet/SCHED-4a 57fe7108f (fix 0b81f48c1 + record 57fe7108f) against d9a8897b6, via git show/archive only.
Nothing executed (no PostgreSQL, no controls, no pnpm). All 19 controls traced by hand against the migration and test.

Findings and ruling items, each checked in the code (not just the record):
1. F1 fixed. db/migrations/0141_schedule_inbox_channel.sql:20 adds `subject_kind IS NOT NULL AND template IS NOT NULL`
   inside the CHECK; test/postgres/schedule-inbox.test.ts:432-445 inserts each NULL; control
   `sched4a-schedule-columns-required` removes the line and the NULL-kind insert is then accepted (declared message).
2. F2 fixed as ruled. 0141:47-48 once-key now ends in subject_kind; the conflict lookup (:62-64) is per kind. Test
   :237-257 lands a notice next to the delivery for the same run. Control drops the kind from the index and reds on
   the unique-violation name. Snapshot carries the 7-column index.
3. F3 fixed. Fan-out (:393-397, message added), free text (:447-454), and never-twice (:193-207, direct second insert
   refused by the index, rolled back) each have a control. The record is honest that F3c mutates the index alone.
4. F4 fixed. a: :473-504 runtime refused the write, worker refused all four reads (two GRANT controls, correctly
   pinned unclassified). b: :506-549 second tenant with the same company/person/subject IDs sees nothing; the control
   really leaks because the fixture reader and membership are set up in tenant 2. c: :575-651 page of 25, cursor, 99
   then 99+. d: :628-641 mark of a lost subject is false and read_at stays NULL. e: :551-573 Maria in two companies.
5. F5 fixed. 0141:85-89 resolves the cursor by tenant, environment, company, recipient, channel and ID only; the
   cursor row is never returned. An ID that matches no row (someone else's, or deleted) still gives an empty page;
   nothing deletes inbox rows on this base, so that is unreachable today. 0066's copy is filed (plan archive :20).
6. F6 fixed as ruled. 0141:62-68 looks for the stored row before the access check and returns 'delivered'; no row is
   written or changed on that path. Test :259-281 hides the subject, replays, gets 'delivered', and the page is empty.
7. F7 narrowed (the ruling allowed this). Record claim 1 and personal-inbox.ts:314-316 now say what the pattern admits.

New harm check on the fix: none found. No grant widened (0141:130-137 unchanged in effect). The replay path skips the
access check but only returns a word to the worker; every read still re-checks membership and the subject live (:97),
and mark goes through the same read (:123). Tenant, environment, company and recipient filters are all still in the
row read and in the cursor. The duplicate guard is now lookup-under-advisory-lock plus the unique index as backstop
(ON CONFLICT removed); two workers on one occurrence serialize on the lock, so no lost or doubled entry.

Counts: 19 manifest entries = 6 old + 13 new; 11 classified (699 -> 710) + 2 pinned GRANT entries
(test/architecture/expected-red-live-target.test.ts:811, :831-832). Consistent. Each new control's original text occurs
once in 0141 and its mutation leaves the declared assertion as the first failure; I found no undeclared second red.

Not blocking; carry to SCHED-4b / RB-10 (suggest one Follow-ups line each):
8. 0141:70-72 — the 25 cap counts distinct people across all kinds, so notices share the budget with deliveries.
   Once 25 people have an entry for a run, a notice to any 26th person raises inbox.recipientLimit and aborts the
   worker's transaction. The ruled case fits (24 delivered + 1 withheld + the holder = 25) and it is loud, not silent.
9. 0141:69 — only 'delivered' is stored. A first attempt that returned 'withheld' leaves no row, so a retry after the
   person regains access writes the entry and returns 'delivered'. A consumer that already told the holder "Sam was
   skipped" must keep its own stored outcome and not call again; "replay returns the stored outcome" holds one way only.
10. Cosmetic: schedule-inbox.test.ts:6 header still names the old three-part key.
Verified by reading: tip is 57fe7108f on the remote; 13 subtests + parent = the record's 14; the runner
(test/helpers/expected-red.mjs:429, :628-640) matches `expected` as a regex and refuses undeclared reds.
Could not verify (nothing run): 19/19 controls red and restored; run time ~2.4 s; personal-inbox 9/9; test:unit
1542/1542 (first round reported 1458 on a shallow clone; the difference is not explained in the record);
typecheck/eslint/prettier; that the snapshot is a true regeneration (its three changed definitions match the SQL
by reading); full CI (pending).

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read: F1-F7 fixed as ruled. Carried to SCHED-4b: (8) the 25-recipient cap counts per kind, not across kinds; (9) store 'withheld' too, so a retry never flips withheld to delivered. (10) is cosmetic; the integrator fixes the comment. Landing is HELD until the owner agrees that a Fable confirm read is enough for Critical permission packets (Mythos unavailable until Dec 15).
