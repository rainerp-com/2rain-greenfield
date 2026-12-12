VERDICT: MERGE
Third confirming review of origin/packet/G16-LINKED-READS-S2 at 24bd00a79 (round 3 = 3043ae41d..tip: 5 commits, no merge; 1 production file, header-reads.ts, +36/-10; 1 test, 1 new control, the record).
Nothing but the review-doc commit sits between the tip confirm2 read (9d63aa1e2) and 3043ae41d. Read by git archive into my own scratch copy; there I ran the packet's unit file with node directly (27/27) and applied all 17 unit-only controls one at a time. No PostgreSQL, no pnpm, nothing edited in the repo.

Round-3 ruling items
1. Item 1 (a cap that reads its header through another line value): FIXED, by the preferred compile refusal.
   packages/canonical-model/src/header-reads.ts:34-40 (collects the same-row values a formula reads), :49-78 (starts from the direct header readers and keeps adding any stored value that reads one already in the set, until nothing grows); packages/canonical-model/src/progress.ts:57-58, :117 (every value in that set cannot be a cap).
   The scenario from confirm2 (10 hours authorized, 8 done, header Quantity lowered, cap rewritten to 5 with no floor) no longer compiles: Hours = Planned hours x 1, Planned hours = Hours per x header Quantity is refused at $.progressMeasures.
   The set follows the same edges the run time uses to decide what to re-derive (packages/canonical-model/src/line-totals.ts:1109-1116): formula operands, and absence-default keys, which must be operands of the same formula (line-totals.ts:2582-2591), so no edge is missed.
   The walk stops at nesting 8; a formula may nest at most 4 (line-totals.ts:107, :2296), so nothing is cut off. My own probe: a four-step chain through arithmetic, a duration and a shift, each at full depth, is all in the set; a value that reads no header-reading value is not.
   A stored derived value cannot read a child total or a header total (line-totals.ts:2303-2309), so there is no second route of this shape through totals.
2. Item 1's test and control: REAL. test/unit/g16-linked-reads-s2.test.ts:884-900 (the two-step case; fixture :809-858).
   Control progress-cap-header-read-closure (the "reads a value already in the set" test replaced by false) reds exactly that one test with its declared message; the direct-case test stays green, so it kills the transitive step and nothing else.
   Control progress-cap-not-header-read (the whole exclusion removed) now reds exactly 2: the direct and the two-step test, both declared, both messages present. So the two-step refusal is caused by the exclusion, not by some other fault in the fixture.
3. Item 4 (end-to-end progress refusal unreachable; accepted): recorded in the record's Decisions as "r2 5 / r3 4 (accepted)". The unit test that carries the argument still passes.

No new silent harm
4. No over-reach, no wider grant. headerReadingFieldIds has one caller (progress.ts:58), so the wider set only refuses more caps; no permission, company, tenant or SQL path is touched. Header reads are new in this packet, so no existing package has a cap this newly refuses.
   The consumed ("done") quantity on the other side goes through the same check (progress.ts:174), so a done quantity that reads its header directly or through a chain is refused too.
   Note, not blocking: Customize still accepts the two-step cap at save and the refusal arrives at compile (the fixture asserts "applied"). Same as the round-2 direct case and what the ruling asked for.

Round-1 and round-2 findings (stayed fixed)
5. All 14 other unit-only controls still red exactly their declared tests, declared count equals failed count, no extra failures: apply-refuses-as-compile 1, parent-relation-only 2, classification-not-laundered 2, header-total-not-read 1, server-written-header-refused 3, line-readers-read-the-header 3, pinned-dependents-checked 1, header-read-closure 3, filter-readers-counted 1, no-sum-of-a-stored-value 1 (its message is a pattern, as before), exposed-total-on-header-only 1, rechecked-at-save 5, progress-edit-narrowed 1, change-document-values-unread 1, rechecked-once-per-save 1.
   Scratch was restored after every control (no difference left at the end).

Counts
6. Real: 28 control entries, 28 distinct names, every anchor occurs exactly once at the tip (17 unit-only, 11 need PostgreSQL). Unit file 26 -> 27 tests, so 1568 -> 1569 fits. PostgreSQL file untouched this round, so 13/13 is the same claim as before.
   Record head f0a16f7a5 is the attest commit; the tip only records that SHA; the last code-bearing commit is d2e5cc868, which is where the record says the 28 controls were run. Record is 80 lines.

Could not verify
- PostgreSQL 13/13 (41 s) and the 11 controls that need PostgreSQL: not run. No production file they exercise changed this round.
- Full test:unit 1569/1569, typecheck, eslint, prettier, regen-shared, the snapshot note, discovery 52/52 and its 96 s figure: not run.
- The harm at run time (a header edit rewriting a cap under its done quantity): shown by reading the interpreter and by compile output, as in confirm2, not on a running database.
- That no first-party (non-Customize) package can give a progress source line its own lines (carried over from confirm2; the accepted item 4 rests on it).
- My scratch run borrowed installed modules from the worktree .claude/worktrees/modest-yalow-9e240a (same lockfile), with the workspace packages pointed back at my scratch copy so mutants were really loaded; scratch was made a private git repository reading the main object store, because two tests call git.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable round-3 confirm.
Note (4), filed for hardening: Customize accepts the two-step cap at save, and the refusal only arrives at compile. Move the refusal to save time when Customize gains compile-on-save checks.
