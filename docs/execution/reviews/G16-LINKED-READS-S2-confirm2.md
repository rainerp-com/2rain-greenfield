VERDICT: FIX
Second confirming review of origin/packet/G16-LINKED-READS-S2 at 9d63aa1e2 (round 2 = 3957084b7..head; 3 production files, 58 changed lines). Read by git show/archive
into my own scratch copy; there I ran the packet's unit file with node directly (26/26) and applied the 16 unit-only controls one at a time. No PostgreSQL, no pnpm, nothing edited in the repo.

Round-2 items 1 and 4 are fixed and the round-1 findings stayed fixed. One problem, in the round's own new protection (item 5):

1. MEDIUM (wrong quantity; a protection that covers half its claim). "A progress cap never reads its header" (record claim 10) holds only when the cap's OWN formula reads the header. A cap computed from another line value that reads the header still compiles.
   packages/canonical-model/src/header-reads.ts:39-51 (headerReadingFieldIds looks at each value's own formula only); packages/canonical-model/src/progress.ts:57-58, :117 (the exclusion);
   packages/postgres-provider/src/module-runtime-interpreter.ts:4163-4205 (a re-derived value that changed makes the values computed from it re-derive too), :2529-2531 (the floor runs only on an action marked as a progress edit).
   Proved in scratch on the lane's own progress fixture: Planned hours = Hours per x header Quantity, and the cap Hours = Planned hours x 1. Customize accepts it and it compiles; the header's edit action carries the dependents and has no progress block; the line edit's derive list holds both values, cap last.
   Scenario: a repair approval authorizes 10 hours on a line and 8 are already done on work tickets. Someone lowers the header Quantity; the line's cap is rewritten to 5 in that same save with no floor check. The books now show 8 done against 5 authorized, the exact harm claim 10 says cannot happen.
   Both the direct and the two-step cap compiled before round 2 (the control that removes the new exclusion lets the direct one compile again), so the round narrowed this hole; it did not open it.
   This is the same shape as round-1 finding 1 (a value derived from a header-reading value). The control progress-cap-not-header-read and its test cover the direct case only.
   Fix: exclude every value in the header-read closure (the walk line-totals.ts already does for the reader proof), not only direct readers; add the two-step case to the test and a control that reds on it.

Round-2 ruling items
2. Item 1 (save re-check cost): FIXED. One bind per save on the final candidate (packages/customization/src/apply.ts:238-253); the per-member check is gone. Measured: the 300-change test runs in about 0.5 s, 1 bind for 10 changes and 1 for 300.
   Control rechecked-once-per-save (a bind put back inside the loop) reds exactly its one test with its declared message; rechecked-at-save (re-check skipped) reds exactly its 5.
   Notes, not blocking: (a) the old "was bound before" condition is gone, so any save whose final package has a refused header read is refused; a package in that state could not have been released, so I see no over-reach. (b) The refusal is always blamed on the last change of the save, even when an earlier one in the same save broke it. (c) The new fifth parameter of applyCustomizationPatches can replace the check; no production caller passes it (candidate.ts:128, ai-draft.ts:1120, :1133). (d) The upgrade replay (one member at a time) still has no save re-check, as before; each member keeps its own check and the compile still refuses.
3. Item 4 (approved change): FIXED by reading. New PostgreSQL case (test/postgres/g16-linked-reads-s2.test.ts:489-553): direct edit refused in Released, change proposed and applied, header 5, both lines re-derived. The applied change runs the ordinary update (interpreter :5006-5037), so the same re-derive call serves it.
   Control approved-change-rederives-lines uses appliedChangeHeaders, which exists (interpreter :230) and is set only on the applied-change path (:5034), so the mutant is not red by a missing name; the header write passes the same request object to that path and to the re-derive (:2131-2133, :2203), so the mutant can red (by reading, not run). The fixture hand-removes the header edit's state rule (test/helpers/linked-reads-s2-fixture.ts:190-216) because Customize cannot build this shape; the unit test saying so still passes.
4. Item 5 (end-to-end progress refusal test): NOT added as ruled. The lane argues the runtime refusal cannot be reached and added a compile-time rule instead (item 1 above is the hole in that rule). The argument holds in the source I read: progress edits are the source line's edit and archive and the header's archive (progress.ts:122-141); none carries header dependents (unit test, passes). For the orchestrator to accept or overrule; on its own not blocking.

Round-1 findings (stayed fixed)
5. All 14 earlier unit-only controls still red exactly their declared tests with their declared messages (no-sum-of-a-stored-value's message is a pattern; it matches). apply-refuses-as-compile now kills 1 test instead of 8: with the member's own check removed the save re-check catches the other 7, which is honest and re-proved on the one-by-one path. The path term reader walks every child a term can have (left, right, from, to, amount against line-totals-schema.ts:372-421).

Counts
6. Real: 27 control entries, every anchor occurs exactly once at the tip; unit file 21 -> 26 tests (1563 -> 1568 fits); PostgreSQL file 11 -> 12 subtests plus the outer test (12 -> 13 as the record counts). Record head 382a78850 is the last code-bearing commit; the tip only records that SHA. Claims 3 and 4 of the record are run together on one line (cosmetic).

Could not verify
- PostgreSQL 13/13, the 11 controls that need PostgreSQL (approved-change-rederives-lines among them), and that the 11 older PG subtests keep their meaning on the swapped fixture: not run.
- Item 1's harm at run time: shown by compile output and by reading the interpreter, not on a running database.
- Full test:unit 1568, typecheck, eslint, prettier, regen-shared, the snapshot note, the discovery timings (99.5 / 107.5 s): not run.
- That no first-party (non-Customize) package can give a progress source line its own lines; the lane's test shows only that Customize refuses it.
- My scratch run borrowed installed modules from another worktree with the same lockfile, and reads one historic file from the main repository's object store.

## Orchestrator ruling (2026-12-11)
FIX round 3, narrow.
(1) The header-read closure must follow progress caps through derived line values. Either:
- refuse at compile any progress cap that reads the header directly or through another line value; or
- floor the cap at the done quantity at run time.
Prefer the compile refusal; it is simpler and fails loud. Add a test for the transitive case (a cap from a line value that reads the header) and a control.
(4) Accepted: the end-to-end progress refusal is unreachable in source. Record the argument; no test is needed.
