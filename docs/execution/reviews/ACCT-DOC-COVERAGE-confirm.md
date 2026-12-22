VERDICT: MERGE

Confirming read of origin/packet/ACCT-DOC-COVERAGE @ 07a42c85c (remote tip confirmed) against 2d2a2cf66: 4 commits, no main
merge in the range, 11 files, +631/-83. Read-only from git show/diff. Nothing run (no PostgreSQL, no runner, no tsc).

FIRST-REVIEW FINDINGS, EACH CHECKED AGAINST THE CODE
1. Finding 1 (withheld row named through its cursor): FIXED. db/migrations/0147_ledger_posting_coverage.sql:106, 112-113,
   126-129: every row orders and seeks on (currency or '', sha256 of type:record); nothing else on a withheld row. Provider
   tuple narrowed (packages/postgres-provider/src/ledger-posting-coverage.ts:30-33). Test asserts the blind reader's pages and
   next-cursor hold no type, record ID or date, and pages by 2 losslessly (test/postgres/ledger-posting-coverage.test.ts:627-662).
2. Finding 2 (budget counted all history): FIXED. 0141:65, 81-83: window filtered before LIMIT, so count(*) is the window's
   candidates plus undated rows. Test :881-928: a 10 001-row company answers `coverage` for one day, `narrow` for the range.
3. Finding 3 (period rules untested): FIXED. Undated bypassed credit note listed in June 2020 and today (:730-749); an issued
   no-rule credit note listed around today and not in May 2020 (:707-727); two window controls added.
4. Finding 4 (one odd currency made the company unavailable): FIXED. 0141:67 folds any value that is not three capitals (NULL
   too) to currency NULL; reader accepts null (provider :24-27). Test :751-777 with 'cad' expects the count.
5. Finding 5: deferred by ruling; recorded as a departure from design section 4 and filed (packet record, Decisions + Filed).
6. Finding 6: FIXED. 0141:93-94 returns NULL only for 'calendar.undeclared' (matches 0073:170-171), else re-raises. The cursor
   ::date cast is gone (0141:112); the reader validates the cursor before the query (provider :94-95); unit file covers both.
7. Finding 7 (archived row counted, named to nobody): taken by the "state it and file it" option the finding allowed. Record
   says so; test :779-805 pins counted, listed, not named. Honest, but still open for the mount round.
8. Finding 8: FIXED. Manifest claim labels for the original nine now read 2,3,4,1,5,7,6,8,8, matching the record.

NEW-HARM CHECK
9. None found. Still a read: no writer, posting, amount or account arithmetic. Company predicate (0141:80), Books gate (:38)
   and grants (:134-135, EXECUTE to north_star_runtime only) unchanged. One reason per record; the NULL currency bucket merges
   odd values but drops no record.

CONTROLS AND COUNTS
10. Nine new controls, each a one-line mutation that keeps every bound $n referenced and whose declared message sits on an
    assert the mutation reaches (withheld-seek, window-before-budget, undated-every-period, window-applied, unrecognised-currency,
    archived-counted, no-calendar; malformed-cursor and malformed-answer run in test/unit/ledger-posting-coverage.test.ts).
    Extra kills on older controls follow from the fixture (the narrow subtest's 10 000 copies are undated rows in company B).
11. Counts real: 16 subtests (11 + 5); 18 manifest entries; CLASSIFIED 702 -> 709 = the 7 new migration-targeted entries;
    snapshot diff is one line naming the function; unit file appended last in package.json and reachability-producers.
12. UNRECONCILED, not blocking: record's test:unit went 1458 -> 1545, but this range adds one unit file with 3 tests and there
    is no merge between the build head 515a2ce3 and 2d2a2cf66. Lane should say where the other 84 come from (CI will show).

LOW, NOT BLOCKING (file for the mount round)
13. 0141:65, 96-98: undated rows count in every window (claim 7 says so), but the record does not state the consequence: a
    company with more than 10 000 issued records that have neither a document date nor an issue grant (a bulk import into a
    type with no posting rule) answers `narrow` for every window, however short.
14. 0141:106: the cursor hash is unsalted. A reader without the type's grant who already holds a record ID from elsewhere can
    hash it and confirm that document has no journal entry, and can watch one withheld row over time. No ID is recoverable.

COULD NOT VERIFY
- 16/16, eighteen MUTATION_RED with exact kill sets, typecheck/eslint/prettier: taken from the record, not run.
- That window-applied and withheld-seek kill nothing beyond their declared sets (plausible by reading).
- Snapshot line vs CI's snapshot job; full CI not dispatched. Controls ran on 3d715c4b; head 2fcdc1f1 adds only the snapshot. Reviewer: Fable 5.2.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read: findings 1-4, 6 and 8 fixed; 5 and 7 deferred and filed as ruled. For the mount round: (12) the integrator reconciles the test:unit count with a real run; (13) state the consequence of more than 10 000 undated records; (14) salt the cursor hash with a per-tenant secret, so a reader holding an ID cannot probe for missing journal entries. Landing is HELD until the owner agrees that a Fable confirm read is enough for Critical money packets (Mythos unavailable until Dec 15).
