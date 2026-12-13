VERDICT: FIX

Confirming read of packet TIME-TOTALS-1 at 27a24acea (fix range 5de73b66b..27a24acea, main-merge content ignored).
Read by git archive only; nothing was executed. Findings 1-4 and ruling item 6 are fixed; the finding-5 fix adds one new wrong quantity.
1. HIGH (new, from the finding-5 fix) - a roll-up over a link to the SAME record type now adds the totalling record's own clocked hours.
   packages/postgres-provider/src/module-runtime-interpreter.ts:12926-12931 (self appended to the asked records), :12923-12925 (comment
   "it has no entries of the counted type, so it adds 0"), :12291 (time.entityId = the counted type), :12855 (roll-up uses the inner plan's time);
   db/migrations/0140_time_seconds_for_records.sql:38-40 (joins entries on entity + record id only; no check of what the record is);
   packages/canonical-model/src/line-totals.ts:641-642 (a self-link, "a phase under a phase", is admitted for a total of totals), :2649-2700 (no same-type refusal).
   What is wrong: the comment's assumption fails when the linked records are the same type as the totalling record. The parent's id is asked
   with the same entity as its children, so its own ended entries are summed into the roll-up.
   Example: Phase with "Actual hours" (time clocked on this Phase) and "Sub-phase hours" = sum of the sub-phases' Actual hours. Phase A has 2 h
   clocked, sub-phases 1 h + 1 h. "Sub-phase hours" on A shows 4.00, not 2.00. Before the fix round it showed 2.00.
   No test or control covers it (the fixture is Job / Repair order, different types).
   Fix: decide the empty roll-up by the permission without adding the parent's seconds - e.g. ask for the parent in a separate call (or a
   separate row whose seconds are discarded) and use it only for the returned-count decision; or refuse a clocked-time roll-up over a self-link
   by name. Add a PostgreSQL case with a self-link (parent with its own time) and a control for it.
2. OK - finding 1 (page snapshot) is fixed for real. :7002-7009, :7044-7045, :12918. The role switch, its two checks and the time read go to
   the snapshot's raw client, so the memo can no longer answer the role check; the role is verified after re-assuming. Reads in a snapshot run
   one at a time (request-context.ts:553, :705), so no sibling read can run while the role is the runtime login. A failed time read no longer
   masks its error (:12972-12978) and the snapshot is discarded (request-context.ts:580). Grant unchanged (runtime only). New PG case at
   test/postgres/time-totals.test.ts:382-402 reads own total and roll-up inside readSnapshot for a permitted and a withheld reader.
3. OK - finding 3 (control split). test/evidence/TIME-TOTALS-1.expected-red.json:113-130: the mutation now deletes only the returned-count line
   and names the C-F4c assertion "a reader without the time permission saw the hours" (test :238-241), which is the first assertion that mutation
   reaches. The wall keeps its own control. All 8 `original` strings occur exactly once; all kill names and messages exist in the test file.
4. OK - finding 5's control is honest for the case it names. expected-red.json:131-147 removes the self-ask; the empty-job assertion (test :255-259)
   is then the first to fail, earlier assertions in that test stay green. It does not see item 1.
5. OK with a gap (not blocking) - finding 4. apps/web/src/surface-composition.ts:4337-4364 and test/unit/time-totals.test.ts:394-424 pin "Hidden",
   the open-clock note and the roll-up branch on the extracted function; the compiled floor (20, and below 20 without a time total) is at :379-392.
   The one call site (:629-637) is still not exercised by any test, and "an older reader refuses" is still not asserted (the ruling asked only for the floor).
6. OK - finding 2 / ruling 6. Gates section is filled (docs/execution/packets/TIME-TOTALS-1.md:41-51); counts match the tree: 7 PG tests, 11 unit
   tests, 8 controls; postgres-69 is registered (package.json:117, test/helpers/reachability-producers.ts:239). Main was merged two-parent (672fc27d5).
   Owed notes for P10, TIME-COST-1 and TIME-CLOCK slice 2 are recorded (:57-58). Record head 56940b3f; only the record changed after it.
7. NOTE - a roll-up on a totalling type with no company now reads Hidden even when empty (:12929-12931, company null is never returned). It was
   already Hidden with any linked record, so this is consistent, but the record does not say it.
Could not verify (nothing run)
- That the page-snapshot case was red before the fix ("reproduced red"): no control names it, and I did not execute it. By reading, the test
  does reach the memoised branch (runtime pool snapshot, :1315-1337).
- unit 1551/1551, PG 7/7 in 92 s, typecheck/eslint/prettier, the 21.0 s / 30.5 s compile timings, and the 8/8 expected-red replay, which ran on
  a local, unpushed commit with migrations renumbered. No architecture-suite result is claimed although the manifest and hygiene list changed.
- Full CI was not run (the record says so).
For the owner
- The page that failed to load is fixed and tested. But the fix for "empty roll-up shows 0" introduced a wrong number in one setup: a record
  that totals the hours of its own sub-records of the same type (phase under phase) now also counts its own hours. One more small fix round.

## Orchestrator ruling (2026-12-11)
FIX round 2.
(1) A roll-up over a link to the same record type (a phase under a phase) counts only the linked children, never the totalling record's own clocked hours, at every depth. Fix both the runtime and the 0140 SQL. Add a test (a phase with its own hours plus child phases) and a control that kills the self-exclusion.
(5) Assert the page call site and that an older reader refuses.
(7) An empty roll-up on a totalling type with no company reads Hidden for everyone. State that in the record; if it should read zero for permitted roles, fix it to do so, with a test.
Reviewer: Fable 5.2 (read permissions).
