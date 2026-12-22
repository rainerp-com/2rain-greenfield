VERDICT: MERGE
Second confirming read of packet TIME-TOTALS-1 at f7f95abc0 (fix range d20c5c572..f7f95abc0: b62eebfc9, cdd94dd25, f7f95abc0; no main merge in it).
Read by git show only; nothing was executed. Round-2 ruling items 1, 5 and 7 are fixed for real; no new wrong number or leak found.
1. OK - ruling 1 (self-link roll-up never adds the totalling record's own hours), fixed in BOTH layers.
   db/migrations/0140_time_seconds_for_records.sql:22-24 (new `counted boolean[]`), :34-37 (one row per record+company), :48 (`AND allowed.counted`
   on the entries join: a not-counted record still returns its row, with 0 seconds and 0 entries);
   packages/postgres-provider/src/module-runtime-interpreter.ts:12927-12935 (self appended, counted only for the linked positions), :12944 (6-arg call).
   The parent still returns a row when the reader holds the permission, so "empty roll-up is decided by the permission" (round 1 finding 5) survives.
   Depth: the roll-up statement lists only direct children (:12752) and the inner total is never itself a roll-up (:12310-12317), so nothing
   is counted twice and a grandchild is never added. Count-of-entries roll-ups are refused (:12313); entries of a not-counted record are 0 anyway.
   Fail-closed checks hold: array length mismatch or NULL `counted` returns nothing (:28-29, :36) -> fewer rows than asked -> Hidden (:12960-12961).
   Example now: Phase A 30 min own, sub-phases 20 + 40 min, a 60 min grandchild: A's "Sub-phase hours" = 1.0, not 1.5, not 2.0.
2. OK - the test for item 1 is real. test/postgres/time-totals.test.ts:416-463: top/middle/leaf of a repair order under a repair order, each with
   its own time; own total and roll-up asserted at three depths, plus Hidden for a reader without the time permission (top and childless leaf).
   Fixture adds the self-link and "Sub-order hours" (test/helpers/time-totals-fixture.ts:90-102).
3. OK - both item-1 controls kill the declared assertion for the right reason. test/evidence/TIME-TOTALS-1.expected-red.json:149-183.
   `-self-link-sql` deletes `AND allowed.counted`; `-self-link-runtime` marks every position counted. Either alone makes the top order read 1.5,
   and the first assertion to fail is "the roll-up added the totalling order's own hours" (test :430-434); the own-hours check before it stays green.
4. OK - ruling 5, page call site. test :469-545 renders the Repair order page through loadSurfaceComposition inside a read snapshot and matches
   "0.5 · Open clocks are not counted." and "Hidden" (never 0.5 / Unavailable) for the withheld reader. The control (json :185-201) empties the
   totals passed at apps/web/src/surface-composition.ts:631-632; the note disappears and the declared assertion (test :524-528) is first to fail.
5. OK - ruling 5, older reader. test/unit/time-totals.test.ts:396-418: the release's own query-catalog requirement is refused ("requires version 20")
   by a reader at 19 and served by the current one. The control (json :203-219) loosens the comparison in
   packages/runtime/src/request-runtime-view.ts (unsupportedRuntimeCapability, :234); the declared message is the first failure.
   Small limit: it proves the shared refusal function on this release's requirement, not a full load of the release by an old runtime.
6. OK - ruling 7. The record states it and keeps it: docs/execution/packets/TIME-TOTALS-1.md:24-25 (a company-less type's roll-up is Hidden for
   everyone, empty included, because a non-empty one is already Hidden by the company wall). The ruling allowed "state it".
7. OK - `time-totals-round-once-rollup` was re-pointed at the shifted parameter ($7) (json :81-82); all 12 `original` strings occur exactly once at
   the head and all 12 kill names and messages exist in the test files. Counts match the tree: 9 PG tests, 11 unit tests, 12 controls.
   Schema snapshot carries the 6-arg signature and both grants (db/schema.snapshot.json:103006, :112779, :112788); no 5-arg caller remains.
   The renumber script the replay used moves expected-red target paths (scripts/renumber-migrations.mjs:11), so the 5 SQL controls still
   pointed at this packet's migration on the renumbered tree. Older tests hold no exact-list assertion the new "Sub-order hours" breaks (test :242-276).
8. NOTE (not blocking, orchestrator may rule) - a record linked as its OWN parent counts its own hours in its roll-up (asked both counted
   and not -> counted; migration comment :18-19 says so on purpose). Not added by this fix: the statement already listed such a record as
   its own child (:12752). Changing a link refuses a self-target (module-runtime-interpreter.ts:6592-6596, "A record can't be linked to
   itself"); I did not establish whether a create with a caller-chosen record id is refused too. The reader sees those hours under the same
   permission in "Actual hours" anyway, so nothing leaks. No test covers it.
9. NOTE (integration) - origin/main now has db/migrations/0140_link_set_open_customer_links.sql, and this branch still carries the two 0138
   files plus its own 0140. The record says the renumber is the integrator's (:38, :53-54); it must happen before the train or the loader refuses.
Could not verify (nothing run)
- PG 9/9 in 92.5 s, the 12/12 expected-red replay (33 min), typecheck/eslint/prettier, rental-customize-discovery 52/52. They ran on a local,
  unpushed commit (0db73f17 = pushed cdd94dd2 + migration renumber only); I cannot see that commit.
- test:unit is claimed 1550/1551 with one red blamed on the record being edited mid-run (TREE_NOT_FROZEN), re-run 5/5 clean. Plausible, not checked.
- CLASSIFIED 693->694 in test/architecture/expected-red-live-target.test.ts:811 (one new migration-targeted control); no architecture-suite run
  is claimed. That the SQL control's mutation applies to the live function text was checked only as an exact, unique string in the migration file.
- The exact page markup the two page assertions match (<dt>/<dd>), and that the page test was red before the control. Full CI not run (rides a train).
For the owner
- The "phase under a phase" wrong number is fixed and tested at three levels; a record's hours-of-its-sub-records never includes its own time.
  Hidden still means Hidden for anyone without the time permission. Ready to go on a train once the migration is renumbered.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable round-2 confirm.
The integrator renumbers the two 0138 files and the 0140 file after main and the train's other members.
(8) The integrator adds a test: a record linked as its own parent either is refused at create or does not count its own hours. If the link can be created, exclude self from the roll-up.
