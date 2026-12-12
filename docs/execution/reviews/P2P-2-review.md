VERDICT: FIX

Review of packet P2P-2 at origin/packet/P2P-2 7f473dd59 (code head 094e40a93; the last commit is the record only),
diffed against its merge base 5ea65f0fd on origin/packet/TRAIN-3 (TRAIN-3 has since advanced to ecbee4cc0). Read in
full: the record, 0149_progress_chain.sql, 0114/0115 (the X31 bodies), the progress binder/reader/schema diff, both
test files, the fixture, the control manifest, design note sections 3.1/3.4/4.3/5/6 and the design read with the
orchestrator ruling and owner addendum (83313c0d7). Read-only. Nothing was run successfully: PostgreSQL files and
controls were not run, and the unit file could not be loaded here (the shared checkout's node_modules is on another
branch), so "18/18", "18 kills" and the X31 binding digest 31046d0b are NOT reproduced, neither confirmed nor refuted.
No money moves in this packet (quantities only, numeric(38,18), text->numeric casts, no float, no rounding): the
arithmetic that exists is exact.

FINDINGS

1. A `reduce` link on a measure that feeds a chained cap is ignored by the cap and by the floor (I4 and I9 hole).
   db/migrations/0149_progress_chain.sql:33-40 (progress_chain_net sums by link ID only), :143-150 (the chained
   check), packages/canonical-model/src/progress.ts:323-338 (the binder refuses a reduce link NAMED in a cap, but
   binds a reduce link on the fed measure that no cap names).
   Failing example, bindable today: measures received (stored cap) and billed (cap linkIds [receive]); add a
   reversal document as `kind:'reduce'` on `received` (this is literally the return shape of design note 3.4:
   "a progress link of kind reduce against that receipt line's measure").
     - receive 100, bill 100, reversal 20: line 112 admits it (100-20 >= 0); for `billed`, base_after = base_before
       = 100 because the reversal's link ID is not in linkIds, so line 150 never fires. Net received 80, billed 100,
       no PROGRESS_FLOOR_BELOW_CONSUMED (I9).
     - receive 100, reversal 20, bill 100: cap is still 100, the bill issues. 20 units never kept are billed (I4).
   The staging reader has the same blind spot (0141:337-338), so it shows 0 remaining and agrees with the wrong cap.
   P2P-4/P2P-6 are told to build on these bodies; P2P-6 following the design note walks into this.
   Fix (either): (a) net a named link's whole measure side, i.e. count reduce-link rows of the fed measure against
   linkIds (and treat a reduce apply on a fed measure as a base decrease for the floor); or (b) refuse in the binder
   any reduce link whose measure has a link named in a cap, by name. Add the test and a control, and state in the
   record that a return is a consuming link of its own measure, not the design's reduce-on-received.

2. The stored-cap arm and the "never below zero" arm of the chain path have no control, and the stored-cap arm has
   no test. db/migrations/0149_progress_chain.sql:112.
   For a chain release, line 112 replaces 0114:141. test/postgres/progress-chain.test.ts never over-receives (there
   is no refusedPost(kinds.receive, ...)), so deleting `(measure#>>'{cap,kind}'='storedField' AND delta > 0 AND
   used + delta > cap)` leaves all 18 subtests green: receive 150 against an order of 100 would issue in every
   business that switches the block on. The `used + delta < 0` half (record claim 2, "a reduce never takes net
   consumption below zero") is asserted once (test :273-277) but no manifest entry removes it; undoing a bill under
   a live credit (80 billed, 30 credited, reopen the bill -> -30) is not tested at all. The 15 X31 controls only
   exercise the non-chain bodies.
   Fix: add "receive over ordered is refused" and "a bill under a live credit cannot be undone" subtests; add one
   control per arm of line 112 (keep both $-free; replace the arm with `false`).

3. The rest of the chain path is a re-typed copy of X31's guards with no controls, and claim 5 has no test.
   0141:42-150 (progress_chain_change), :171-213 (progress_chain_floor), :228-341 (progress_chain_remaining).
   The header comment (0141:10-12, "kept by name, not copied") is true only for the non-chain dispatch; the chain
   release runs new copies of: the source-line lock (:81-89), the company predicate (:69, :86, :99), the header
   proof (:54-58), the unit check (:105-106), the original lookup (:117-124), the source floor and parent-archive
   floor (:191-194, :211-213), and every reader refusal (:241-244, :265-275, :277-305, :331-335). X31 has a control
   for each of these in 0114/0115; P2P-2 has none, and after P2P-11 every purchasing tenant runs these copies.
   Claim 5 ("X31's authority, company and posting-release rules extended to the cap's named links' types") is not
   tested: no subtest reads the billed figure as a principal who cannot read the receipt or return type, from
   another company, or with a contributor posted under an older release. Example that would pass today: at :267
   read the permission types only from the measure's own bindings (add `WHERE b->'measure'=measure`) and delete
   `OR named ? (b#>>'{link,id}')` at :290 -- a person who may read invoices but not shipments then learns
   received-minus-returned, and no test reds (every read in the file is by the all-permission manager). The record's "(red: foreign source = unknown source)" names a red that
   is not in test/evidence/P2P-2.expected-red.json.
   Fix: minimum for a Critical packet -- reader subtests for unreadable named-link type, other company, and a
   contributor unknown to the current bindings, each with a control; plus chain-path controls for the source-line
   lock (the racing-bills test is the kill), the company predicate (the foreign-source test is the kill), the unit
   check and the two floors. Correct the 0141 header comment.

4. Claim 6 is only partly tested. test/unit/progress-chain.test.ts:64-110 has five variants (reduce link, own link,
   unknown link, repeat, cycle). "A link of another source line or unit" (progress.ts:331-333) has none: deleting
   those three comparisons keeps the file green, and a cap could then net shipments in boxes against invoices in
   each, or links of a different source line type. Fix: add the two variants (a named link whose measure has another
   sourceLineType; another unitField).

5. "Nothing changes until the block is switched on" omits a cost change for every tenant. 0141:20-29, :152-161,
   :215-219, :343-347. Each apply, undo, source-line edit and staging read now parses the whole operation catalog
   one extra time (progress_chain_release) before reaching the unchanged X31 body; platform.progress_apply/undo also
   change from LANGUAGE sql to plpgsql. Behaviour is the same (an unknown release still yields NULL -> X31 path ->
   PROGRESS_STALE_RELEASE), but the record gives no timing and the staging reader is on list/detail read paths.
   Fix: measure progress-quantity's reader and apply timings base vs head and put the number in the record, or
   decide the dispatch from the catalog already loaded (progress_operation's `op` for apply/undo/floor).

6. Record and comment accuracy.
   - docs/execution/packets/P2P-2.md:6 cites the design read at `reviews/PROCURE-TO-PAY-DESIGN-design-read.md`; it
     is at `docs/execution/reviews/...` on origin/packet/PROCURE-TO-PAY-DESIGN. The code comments cite
     docs/design-notes/PROCURE-TO-PAY.md, which is not on this branch (dangling until the design merges).
   - test/unit/progress-chain.test.ts:150 says the digest was measured on c3910fd2; the record's base is 5ea65f0fd.
     Re-measure on the stated base or correct the comment.
   - The record's Decisions say reduce originals are stored negative, but not that the design's return shape
     (reduce on the received measure, note 3.4) was replaced by a separate `returned` measure; with finding 1 this
     is the decision the next two packets most need written down.
   - Design read amendment 4 (closed books / company-wall red per new table) is argued "not applicable"; accepted
     for closed books (no ledger or stock write), but the company-wall red is claimed and absent (finding 3).

CHECKED AND FOUND TRUE
- Sign constraint (0141:17-18): all four cases right; every existing row satisfies it. Drop name matches the
  auto-named table check of 0114:20.
- I4, I9, returned <= received, credit and undone-credit refusals, return-after-billing admission and the reader's
  -10: the SQL does what claims 1-4 say for the fixture's shape (return = consuming link of its own measure).
- Lock order is X31's; every writer of any link on a source line takes the same source-line lock, and the chained
  check runs after it and after the legs are written (plpgsql takes a fresh snapshot per statement, so
  progress_chain_net sees this invocation's rows).
- Non-chain releases reach the untouched 0114 progress_change and the renamed, body-identical 0115 floor/reader;
  grants on the new platform.* wrappers match the old ones; the renamed internals are revoked from the runtime role.
- The four controls name text that occurs exactly once in 0141 and each listed kill is the first failing assertion
  of its subtest; CLASSIFIED 693 -> 697 matches four new entries. The X31 controls stay classified live (the gate
  follows RENAME / SET SCHEMA).
- 0141 and rung 109 are next on the base (0140, 108). Shard postgres-64: 270 + 150 = 420 of 480. Record is 51
  lines; changedPaths match the diff; nothing outside the packet's scope; no first-party names in engine code or SQL.

FOR THE OWNER
The new rule "you can only bill what was received and kept" works for the way the tests set it up, but there is a second, equally valid way to set up a return (the way the design note itself describes) where the rule silently stops working: goods sent back would still be billable. That must be closed before the supplier-return work builds on it.
The safety checks around it are also thinner than the packet says: several protections were re-typed for the new path without the "break it on purpose and watch a test fail" proof, including the basic "cannot receive more than ordered". About a day of fixes; no money or existing data is at risk today because no business has this switched on yet.

## Orchestrator ruling (2026-12-11)
FIX: all six findings. (1) Blocking: a reduce link on a measure that feeds a chained cap counts in the cap and floor; returned goods are never billable again; test and control in the design note's own return shape. (2)-(4) the missing tests and controls, including the company wall in the manifest. (5) Parse the operation catalog once per release, not per call, or record measured timings showing no cost. (6) Record accuracy, and record the return-shape deviation from design 3.4. Reviewer: Fable 5.2.
