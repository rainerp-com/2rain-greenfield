VERDICT: FIX
Confirming review of origin/packet/G16-LINKED-READS-S2 at 006849594 (fix round = a16256302..head). Read by git show/archive; in my own scratch copy
I ran the packet's unit file with node directly (21/21 pass) and applied all 15 unit controls one at a time. No PostgreSQL, no pnpm, nothing edited in the repo.

All seven findings are closed and I found no remaining read leak. One new problem comes from the fix round itself (fix 6):

1. MEDIUM (new in the fix round: slow saves, then saves that fail). Once an app has one header-reading value, the save re-check runs a whole normalize + bind after EVERY later patch member, on every candidate compile.
   packages/customization/src/apply.ts:174, :239-247 (per-member check); packages/customization/src/apply/derived-value.ts:410-427 (bindStatus / headerReadsStatus); packages/customization/src/candidate.ts:120-133 (each candidate compile replays the whole patch chain from the base); packages/customization/src/sandbox.ts:23-26 (a tenant compile is killed at 90 s).
   Measured on the packet's own rental fixture, this laptop: one bind is about 0.29 s. 20 plain addField members: 1.3 s without a header read, 5.6 s with one; 30 members: 8.6 s. (One earlier run of 20 members took 33 s; I treat it as machine noise, the repeat was linear.)
   Scenario: a shop adds "Required = Quantity per x Quantity" and then keeps customizing. Every later save replays all earlier changes, so after 50 more changes each save is about 15 s slower, after 100 about 29 s, and at roughly 300 the re-check alone uses the 90 s limit and no further Customize change can be saved. The step cache does not help: a new step always replays its whole prefix (sandbox-step-cache.ts:14-27).
   The check is also per member, so a change set that is valid only as a whole would be refused at its first member (not searched for; no example found).
   Fix: bind once after the last member of the call (or only after member kinds that can change the answer: queries, roles, classifications, links, derived values, server writers), keeping the same sentence; add a test that bounds the number of binds; re-measure.

Confirmed fixed (not findings)
2. Finding 1: the closure walks stored values in evaluation order (line-totals.ts:2637-2679); I6 and the reader proof run for every value in it. Controls header-read-closure, classification-not-laundered and line-readers-read-the-header each killed exactly their declared tests with the declared message.
3. Finding 2: filter and aggregate readers are counted (:2150-2160); a total on another record or over another link is refused (:2785-2803), a total of a total included; a sum query of the value cannot normalize. A total on its own header is safe: I compiled a package with a second, narrow get of the header (no Quantity) and it does carry the total's descriptor, but the runtime withholds a total unless the reader passes the line list that selects the summed value (semantic-query-gateway.ts:2080-2112), and that role is one the proof already holds to the header read. A resolve match key on the value binds but the compiler refuses a non-text key (compiler.ts:1229-1247).
4. Finding 3: move-with-patch PG case and its own control exist; update and move branches are split; I4 and I5 unit tests pass. The ruling's "approved change applied" PG case was NOT added; the lane argues no such write exists. That does not block: an approved change runs as updateRecordEffect (module-runtime-interpreter.ts:5006-5037, :6093-6110), so the update branch re-derives it either way. The lane's reason was shown only for Customize-generated edit preconditions.
5. Finding 4: refusal only when the patch holds a read field (interpreter :2193-2203, :4366-4373). Tested on the helper only; the refusal itself has no end-to-end test (LOW, not blocking).
6. Finding 5: duplicate check removed; the control now mutates termFields and reds only on the total sentence's assertion.
7. Finding 6: a later member that breaks a bound header read is refused at save with the compile's sentence; control rechecked-at-save killed exactly its 4 tests. Its cost is item 1.
8. Finding 7: no TypeScript reader returns change values (the two files the test skips only insert); SQL readers pick values by named field id (0098:500-506, 0097:323, 0115:126) and line entries are keyed line.<id>.<field>; the event payload is metadata only (interpreter :5835-5856).
9. Counts are real: unit file 11 -> 21 tests (1553 -> 1563 fits), PG subtests 11 -> 12, 24 control entries, every anchor occurs exactly once; all 15 unit controls red exactly their declared unit tests.

Could not verify
- PostgreSQL 12/12, the 9 PG-only controls (both split-branch controls among them) and the PG kill of header-read-takes-line-maximum: not run.
- Full test:unit 1563, typecheck, eslint, prettier, regen-shared: not run.
- The total-withholding in item 3 is from reading the gateway, not from a running database.
- The record's discovery-test line (91.9 / 94.1 s; the earlier record said "under its unchanged 90 s"): the only 90 s limit I found is the sandbox's, so "limit unchanged" is unchecked; the slowdown it shows fits item 1.
- Reports and measures over the line value (safe only if offered fields come from the source query's selections; not traced); the upgrade-replay path (upgrade-replay.ts:662); roles granted outside staffRoles (already filed by the lane).

## Orchestrator ruling (2026-12-11)
FIX round 2, narrow.
(1) The fix-6 save re-check must not cost a whole normalize-and-bind per later patch member. Run it once per save on the final candidate, or incrementally, and keep the same refusal. Add a timing test showing that save cost does not grow with the number of changes, using a fixture of at least 300 changes, under the unchanged 90 s limit. Add a control that reds if the re-check is skipped.
(4) and (5) Add the 'approved change applied' PostgreSQL case and one end-to-end progress-refusal test.
Everything else is confirmed fixed.
Reviewer: Fable 5.2 (permissions: read).
