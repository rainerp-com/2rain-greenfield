VERDICT: MERGE
Confirming read of packet/CLOSE-1 at c1ad174b6 (fix commit) against e73147dd0. Read-only; nothing was run.
M = db/migrations/0152_ledger_books_close.sql, T = test/postgres/ledger-close.test.ts,
R = docs/execution/packets/CLOSE-1.md, X = test/evidence/CLOSE-1.expected-red.json.

1. The record's gate results are missing (docs-only repair before the train; not a code defect).
   R:65 says "See the Fix-round gates line appended below"; no such line exists. R:56 says the 20 controls
   "all run red at the head below"; there is no head, and the record-claim block of the first round was deleted.
   GitHub shows no run and no pull request for c1ad174b6. So no one has recorded running the 21 subtests, the 20
   controls, or the three other suites whose fixtures changed. The lane (or the integrator) must run them and
   write the real line; the train's full CI is the gate. Counts that can be checked by reading are real:
   21 subtests in T, 20 entries in X, each original text present exactly once, 10 new migration-targeted
   entries = the 703 -> 713 bump (test/architecture/expected-red-live-target.test.ts:811).

2. Every ruling item is fixed in the code, not papered over (by reading).
   (1) Due reversals: M:150-153 counts not-posted obligations due on or before the close date, M:250 refuses by
       name, never acknowledgeable. Column names and states match REVERSE-1's real table (its 0141:55-73:
       company_id, reverse_on, state in due/held/posted). Absent table = none; renamed column = Close fails (T tests both).
   (2) Crossed company and tenant: T "a member of one company cannot close or reopen another..." with
       company-scoped members; control close-company-scope on M:114.
   (3) close-own-permission added (M:221). (4) Real lines, three account shapes, closes; then refused on a stray balance.
   (6) Route table: T proves the writer is the only routine that writes entries/lines/balances and no role holds
       a write grant, then drives 11 kind/date-basis rows at the closed date after a real gateway Close. All 11
       reach the writer's date check by reading 0103:40-73. Control close-route-writer targets the live writer (0103).
   (8) Trigger on the column, M:80-90; setter and owner UPDATE both tested; fixtures moved to one helper.
       No other statement in the tree sets closed_through (only 0071:279, replaced, and M:100).
   (9) All three controls now red on a commit ("admitted"). (10) Four cases added, each with a control.
   (11) exceptions kept on the row with a length CHECK, M:52, 62-63, 264. (13)(14) recorded, R:39-41; messages name the limit.
   (7)(12) and landing (5) recorded, R:42-43, 53-54.

3. Each new control kills its declared assertion for the intended reason (walked by hand, all 10 new and the 3 changed).
   No undeclared red found: e.g. close-coverage-unknown (known := true) reds only the two declared subtests;
   reopen-later-date and reopen-reason-length red on the unnamed table CHECK text, as their claims say.

4. Integrator trap not in the landing conditions (loud, not silent).
   REVERSE-1's test/postgres/ledger-document-post.test.ts:1016 sets closed_through with a plain owner UPDATE.
   On the merged tree the new trigger refuses it (ledger.closeUnaudited). It must move to
   test/helpers/ledger-closed-through-fixture.ts. Add this to R's landing conditions.

5. Notes, no action required now.
   - The route table's rows are writer parameters, not the product's own posting functions; the "one writer"
     catalogue check (T:1515-1528) has no control of its own, and its text match would miss dynamic SQL.
   - The trigger covers UPDATE only: an owner INSERT of a company row with a date already set needs no record.
   - The crossed-tenant case is refused by the inherited grant check (ledger.approvalRequired); no new control.
   - M:185 moved the direction CHECK to an ALTER TABLE so one control can remove both guards; same constraint.
   - Secret-shaped strings: none added by the fix commit (.gitleaksignore lines arrived via the main merge).

Could not verify
- Any test or control result at this head (no PostgreSQL, no pnpm). In particular: that the raw 50,001-line
  fixture runs inside the suite's time budget; that the gateway returns the refusal name that
  close-real-lines and close-reopen-unaudited expect for their gateway kills; that db/schema.snapshot.json
  matches a fresh replay; that record-claim-fidelity accepts a record without its claim block.
- Close against the real ledger_posting_coverage, and a real due reversal: both are merged-tree landing conditions.

For the owner
The fix does what the ruling asked: a month can no longer be closed while an automatic reversing entry for it is
still waiting, a bookkeeper for one company cannot close another's, and the closed date cannot be moved by anyone
without a record. What is missing is paperwork: the record does not say the tests were run, so the train's full
run is the first real proof.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read. Every ruling item is fixed by reading.
Conditions before the train:
(1) Met after this read: 5a324eddf records the gates at bb83749d4 (real counts, 20 controls run) and restores the record-claim block. bb83749d4 changes only a control's replacement escaping.
(4) INTEGRATOR TRAP: on the merged tree, REVERSE-1's test/postgres/ledger-document-post.test.ts:1016 sets closed_through with a plain UPDATE, which CLOSE-1's new trigger refuses. Change that test to use the close setter. Never weaken the trigger.
(5) Noted: add a control for the one-writer catalogue check; the trigger covers UPDATE only.
