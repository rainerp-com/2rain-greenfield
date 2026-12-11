VERDICT: FIX

Packet TIME-TOTALS-1, head f95073030, reviewed range 56c3781fd..f95073030 (the packet's own 8 commits, 31 files).
Read by git archive only. Nothing was executed: the unit file does not load against the laptop's installed
modules (zod mismatch) and the PostgreSQL file was not run (the committed tree carries two 0138 migrations).
Finding 1 is therefore from reading the code, not from a failing run; findings 2-5 are from reading too.

1. HIGH - a record page with a clocked-time total fails inside the page's read snapshot.
   packages/postgres-provider/src/module-runtime-interpreter.ts:12896 and :12940 (resolveTimeTotals), with
   :1321 (statementMemoClient), :7008 (memo rule), :13310 / :13326 (roleFacts in assume / restore).
   What is wrong: in a page snapshot executeQueryOnClient receives statementMemoClient(client, snapshot),
   which answers any statement starting with SELECT from the snapshot memo, keyed by text and values.
   resolveTimeTotals calls MODULE_RUNTIME_READ_ROLE.restore(client, true) and .assume(client, true) on that
   client. Both verify with the same parameterless `SELECT current_user ...` (roleFacts). restore sends it and
   the memo stores "current role = north_star_runtime". assume sends SET LOCAL ROLE, then its roleFacts is a
   memo hit and returns the stored runtime-role row, so the check at :13311-13317 throws
   MODULE_ROLE_ASSUMPTION_INVALID. ReadSnapshot.join then discards the snapshot.
   Failing example: the record's own "Test it yourself" - open a Phase that has "Actual hours" in the web app
   (apps/web/src/app-server.ts:790-793 renders the surface inside readSnapshot). The get throws on the first time total; the
   page shows no fields (or errors) for every reader, with or without the time permission.
   Why the tests miss it: test/postgres/time-totals.test.ts:125 calls queryGateway.invoke outside any
   snapshot, so it takes the withModuleRuntimeRole branch with the raw client (:1298, :1332). No test reads a time
   total through runtime.readSnapshot or the web page.
   Fix: do the role switch and the time read on the snapshot's unmemoised client (or key/skip the memo for
   role-fact statements), and keep a real verification of the role after re-assuming it. Also make the
   finally block safe when the time statement itself failed (SET LOCAL ROLE on an aborted transaction throws
   and masks the first error). Add a PostgreSQL case that reads the Repair order and the Job inside
   w.world.runtime.readSnapshot(...) and through the record page, for a permitted and a withheld reader.

2. MEDIUM - the record cites no gates; "BUILT" has no evidence behind it.
   docs/execution/packets/TIME-TOTALS-1.md:58-60 ("See the Gates round below (filled at the end of the
   build)") - there is no Gates round below. :4 says "CI tier: pending full".
   What is missing: no unit, typecheck, architecture or PostgreSQL result; no expected-red replay for the 7
   controls (so "really reds" is asserted nowhere); the design read's amendment 10 item (publish the chain
   once through the isolated worker, seconds against the 90 s limit, added unit-suite seconds) is absent;
   amendment 3's owed note for P10 ("an approved entry still counts" control) is not recorded.
   Example: finding 1 would have surfaced in any run that drove the page; nothing in the record shows one.
   Fix: run and record the gates and the 7-control replay on a tree with the 0138 pair renumbered (name the
   SHA and the rename), and add the two owed notes.

3. LOW - control `time-totals-withheld-whole` reds, but its mutation is over-broad: it also removes the company
   wall, so the returned-count clause has no control of its own.
   test/evidence/TIME-TOTALS-1.expected-red.json:114-118; test/postgres/time-totals.test.ts:354-369;
   packages/postgres-provider/src/module-runtime-interpreter.ts:12922-12930.
   What is wrong: the replacement `true ||` switches off both the returned-count check and the company-wall
   clause. The C-F4e test uses foreignJob (one order in company B), which the wall alone already hides.
   Example: delete only `read.returned === new Set(input.records).size &&` - C-F4e stays green. The check is
   in fact held up only by the C-F4c test, which no control names for it. (Within one company a reader holds
   the time permission for all records or none, so a same-company "partial sum" cannot be built.)
   Fix: make the mutation remove only the returned-count clause and name the C-F4c test as its kill
   ("a reader without the time permission saw the hours"); keep the wall mutation as the separate control it
   already is. State in the claim that C-F4e reduces to all-or-nothing inside one company.

4. LOW - the record page's "Hidden" and "Open clocks are not counted." have no test (claim 8).
   apps/web/src/surface-composition.ts:623-645.
   What is wrong: the only tests of the wording cover the approval text and the Customize form
   (test/unit/time-totals.test.ts:250, :285). Nothing renders a record page with a clocked total, so the
   override of "Unavailable" to "Hidden", the appended note, and the roll-up branch
   (aggregandTotal.source) are unexercised. The design's test list owes both.
   Example: change 'Hidden' to '0' at :642, or drop the roll-up branch at :634 - every test stays green.
   Also claim 7: test/unit/time-totals.test.ts:89-126 asserts the floor flag and the constant only; unlike
   test/unit/rollups-nested.test.ts:150-166 it never compiles a release and asserts the query floor is 20
   (and below 20 without a time total), nor that an older reader refuses.
   Fix: add that compiled-floor assertion, and one page-level test (permitted reader: "1.0 · Open clocks are not counted."; withheld reader:
   "Hidden") for the record's own total and for the roll-up; it also covers finding 1's path.

5. LOW - a roll-up with no linked records shows 0 to a reader without the time permission, not "Hidden".
   packages/postgres-provider/src/module-runtime-interpreter.ts:12922-12923 (returned 0 === size 0).
   Example: a Project with no Phases shows "0.00" to a person without "See Phase time"; when the first
   Phase is linked the same field turns to "Hidden". Claim 5 and the test-it-yourself line say that person
   sees Hidden. Nothing private is disclosed, but the behaviour is not the claim, and
   test/postgres/time-totals.test.ts:222-223 pins "0.0" only for a permitted reader.
   Fix: either state the empty case in claim 5 and pin it with a withheld-reader assertion, or ask the
   function for the totalling record itself so an empty roll-up is also decided by the permission.

6. NOTE (not blocking) - the brief's base is wrong for this branch.
   docs/execution/packets/TIME-TOTALS-1.md:7. The branch sits on packet/FAB-GAPS-3-S1 56c3781f, not on the
   TRAIN-3 tip; against origin/packet/TRAIN-3 the diff is 77 files and carries X5-DOCGEN-2, which TRAIN-3
   reverted. The integrator must also renumber the two 0138 migrations before 0140 can install.

Each manifest `original` occurs exactly once in its target file. No money is in the packet (hours only).

For the owner
- As written, the record page that shows clocked hours would fail to load in the real app; the tests did not catch it because they read the number a different way than the page does.
- It needs one fix round: repair that page path, test it through the page, and record the test runs, which are missing from the write-up.

## Orchestrator ruling (2026-12-11)
FIX: findings 1-5; 6 is handled at integration. (1) Blocking: a record page with a clocked-time total must load. Reproduce it in a real page-read snapshot test first, then fix the memoised role check so the module role is assumed once per read. (2) Fill the Gates section with real results: unit, PostgreSQL, typecheck, the 7-control replay, and the amendment 10 timing. (3) Split the control so each clause has its own kill. (4) Tests for the Hidden and open-clock text, and the query-floor assertion. (5) A reader without time permission sees "Hidden", never 0, including on a zero-link roll-up. (6) Merge origin/main (never rebase); the 0138 renumbers happen at train integration, not here. Reviewer: Fable 5.2.
