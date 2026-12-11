VERDICT: MERGE
Third confirming review of origin/packet/ME-1a @ eb92b7dda (fix round 3: 395ab2577..eb92b7dda) vs adec96086, by git archive only. Reviewer: Fable 5.2.
Run: expected-red-live-target.test.ts on the archive (node + tsx, no pnpm): 13/13, CLASSIFIED 703. A script over all manifests: every
control original in a file changed this round matches once (24 checked, 0 stale). All else traced by hand; no PostgreSQL.
All five round-3 ruling items are built, the round-1 and round-2 fixes stayed, and I found no silent harm. Nothing blocks.
ROUND-3 RULING, ITEM BY ITEM
1. [RULING 1, built] The company page shows the stored home currency and the form starts at it.
   Where: packages/domain/src/app/builder.ts:289 (the page now reads bookkeeping_company_get, a clone of the company get under the same
   permission); packages/postgres-provider/src/ledger-report-read-model.ts:218-273 (adds the stored currency and a state: required /
   open / frozen / unavailable); packages/domain/src/bookkeeping/workspace.ts:39 (a "Home currency" fact), :109-116 (required, starts
   at the stored value, no declared CAD), :82-83 (Task not offered when frozen or unreadable); 0141:148-164 (comment corrected, `posted`).
   Example: company on USD, no entry: the page says Home currency USD and the form opens at USD, with no "Not set" option at all
   (control-semantics.ts:104-108 only draws it for optional choices). New company: "Choose home currency", required. Company with an
   entry: the fact is shown and "Set books start" is gone. Owed company with entries: state is required, so the Task is still offered.
   Proof: a real HTTP page test, test/postgres/ledger-report-reads.test.ts:320, on all three cases; plus a unit test.
   Fails closed: if the read adds nothing (:230) the state value is missing, a missing value never satisfies a condition
   (surface-composition.ts:1066-1077), so the Task is withheld rather than opened empty on a company that has a currency.
2. [RULING 2, built] Every kill's `expected` text in ME-1a.expected-red.json is distinct (scripted: 17 entries, no repeated message).
3. [RULING 3, built] Exact SQL re-name facts restored: test/postgres/ledger-books-by-hand.test.ts:915-924 (booksStart same->same,
   homeCurrency CAD->CAD); home-currency-renamed-is-a-fact now kills it.
4. [RULING 4, built] ledger.homeCurrencyRequired through the operation gateway, new company (null) and owed company (''), :1298-1359;
   nothing is stored after the refusal. Killed by home-currency-untouched-required (0141 `AND false` -> the call succeeds with CAD).
5. [RULING 5] Bound to FX-2; nothing to check here.
CONTROLS (by trace, not run)
- New: form-shows-stored (read model returns null -> page test's USD case), read-only-once-posted (0141 posted false -> Task offered
  on the posted company), form-required, ta[REDACTED-TOKEN-SHAPED], form-not-preselected (adds a declared CAD -> the empty case).
  Each matches once and reds exactly the assertion it names, for the stated reason. owed-is-shown also reds the page test's first case.
- 702 -> 703 is the one new SQL control. Test counts fit the diffs (books-by-hand 57 -> 58, report-reads 10).
NO NEW HARM
- No wider grant: the new read uses the existing report capability and the company's own read permission; ledger_report_home_currency
  keeps its signature, REVOKE/GRANT, tenant and environment from the trusted context, and answers only under ledger_report_access.
- No amount, quantity, rate or posting function touched. Setter and apply bodies unchanged this round (only the read function).
- Authored release diff is exactly: the new query, the page's data source, one fact, the description, two conditions, required, defaultFrom.
- The agent/API path is unchanged: conditions and `required` are page-only; a field-less call keeps its pinned input.
RECORD NOTES (not blocking)
6. A person who may configure books (books_configure) but may not read the journal (journal_read) no longer sees "Set books start" on
   the page: state is unavailable (workspace.ts:83; 0071:419-428 vs 0074:413). Deliberate and stated in claim 5, safe direction, and
   the operation itself still works. Worth one line under Filed so a role preset gives both.
7. The "unavailable" condition has no control of its own: it is asserted (same deepEqual as "frozen", test/unit/ledger-report.test.ts)
   but only the "frozen" line is mutated. Removing it would show "Choose home currency" to the reader in note 6 on a USD company.
8. The company page now waits on one ledger read; a timeout there throws (read-model.ts:246-250), so it may fail the page (not traced).
9. Every books-start move from the page now sends the stored currency, so each receipt carries a homeCurrency fact X -> X. Declared
   in Decisions; source is kept (home-currency-untouched-keeps-source).
10. The owed company's page state (required, Task offered after entries) is by trace only; the page test covers new / stored / posted.
COULD NOT VERIFY
- The 17 + 4 controls red-and-restored and every PostgreSQL count (no database run); the unit test (traced, not run).
- app.compiled.json (+807 lines), the re-pinned release digests (X9 root, two rental-chain fixtures), schema snapshot, check:app-release.
- Full test:architecture was not re-run by the lane this round (record says so); full CI rides a train.

## Orchestrator ruling (2026-12-11)
FIX, narrow. No production defect remains; the two items are bookkeeping and test coverage.
(1) Rebuild apps/web/release/app.compiled.json from the packet's base so the lineage is base +1 entry, as the record claims. Recompile from base; never hand-edit the lineage.
(2) Add a test and an expected-red control proving that a reader without journal_read sees the "unavailable" state (ledger-report-read-model.ts:244/:270) and has the Task withheld (workspace.ts:83). Run the control red on the pushed commit.
(3)-(5) Record them in the record's notes only; no change.
The next confirm reads only (1) and (2).
