VERDICT: FIX
Confirming review of origin/packet/ME-1a @ c089ffa11 (fix round 49fa7ea0c + c18bca641) vs 17e28a2b4, by git archive only. Reviewer: Fable 5.2.
Run: test/architecture/expected-red-live-target.test.ts on the archive (node + tsx, no pnpm): 13/13. All else traced by hand; no PostgreSQL.
BLOCKING
1. [MONEY, silent] The form still resets a USD company to CAD; finding 4's harm moved from SQL to the screen.
   Where: packages/domain/src/bookkeeping/workspace.ts:89-96 (choice, defaultValue 'CAD', no stored-value prefill);
   apps/web/src/surface-composition.ts:2355-2371 (choiceDefault falls back to the declared default); 0141:132-133.
   Example: company set to USD on 2026-01-01, no entry yet. The owner opens Set books start to move the date to
   2026-02-01 and does not touch Home currency. The dropdown already says CAD, so the form sends CAD; SQL treats it
   as named, stores CAD with source 'owner', and the first entry freezes it. The record admits this
   (docs/execution/packets/ME-1a.md:33 "must pick USD again"). The SQL blank-keeps path (0141:132) is correct and
   tested, but the page only sends blank if the owner picks "Not set". "The review shows CAD" is not "can never".
   Also: (a) the owed company's one irreversible setting is preselected CAD; (b) an untouched preselect is always
   recorded source 'owner', never 'default', so FX-1 reads "nobody chose" as "the owner chose" (ruling item 8);
   (c) the company page shows no stored currency beside the form, only the trial balance / GL notes do.
   Fix: prefill the choice with the stored home currency (CAD only when none is stored; no preselect for an owed
   company), plus a test that an untouched form on a USD company keeps USD.
2. [MONEY, record] After postings, re-naming the stored currency flips its source to 'owner' with no change fact.
   Where: 0141:61-64 (the same-value branch runs before the freeze check and updates home_currency_source).
   Example: backfilled CAD company with entries; the owner (or item 1's CAD preselect) submits the stored date and
   CAD: it succeeds, the facts show only booksStart old = new, and source goes backfill -> owner. No test or control
   covers the post-entry flip (ledger-home-currency.test.ts:209-228 uses a company with no entry).
   Fix: record the source change as a fact, or rule it intended and test it.

FIXED AND SOUND (first review findings)
- 1/2: the four ACCOUNTING-1-s1a-ii controls target 0141; each original matches exactly once (:83, :128, :122,
  :120). Both backfill UPDATE controls pinned unclassified; CLASSIFIED 699; the live-target test passes.
- 4 (SQL only): 0141:132; control home-currency-blank-keeps-stored kills exactly its subtest
  (test/postgres/ledger-books-by-hand.test.ts:815) for the right reason (a homeCurrency fact appears).
- 5: owed company driven through apply, gateway and executor (:1195-1262); a field-less call refuses
  booksStartLocked and leaves it owed; the report note says owed (ledger-report-read-model.ts:770-776).
- 6: any case accepted, stored uppercase (0141:115); 840, {}, 'US', 'dollars', 'GBP' refuse ledger.unknownCurrency.
- 7: executor case with a control on ledger-capability-executor.ts:94; field-less attested input asserted exactly.
- 8: home_currency_source + CHECK (0141:39-41); backfill writes 'backfill', NULL for the owed company.
- No new harm in: frozen after postings (0141:65-67, owed exception only when nothing is stored); crossed company
  (the new read uses ledger_report_access plus trusted tenant/environment; the read model passes the page call's
  own four access arguments); grants (new read: PUBLIC revoked, runtime only, as 0106; the setter has no role).
  No INSERT of a currency without a source anywhere in the tree.
- Controls: by trace each of the 13 kills only its declared subtests, for the declared reason.

RECORD NOTES (not blocking)
3. home-currency-any-case and home-currency-through-executor red the same assertion with the same message
   (ledger-books-by-hand.test.ts:1172). 4. The digest pin hashes the attested input; it reads no stored digest.

COULD NOT VERIFY
- The 13 controls red-and-restored and every PostgreSQL count in the record (no database run here).
- test/architecture/ledger-journal-core.test.ts (the choice pin) would not load in the archive (the shared dir's
  zod is another version); the authored release does carry the exact pinned presentation.
- The record's "6 architecture reds are sandbox-only" claim; full CI (pending, rides a train).

## Orchestrator ruling (2026-12-11)
FIX round 2.
(1) Blocking, money. The Home currency choice has no preselected value. It shows the stored currency when there is one; otherwise it is empty and required. An untouched form never sends a currency, so a USD company can never be reset to CAD. Source 'owner' is stored only when a person actually picks a value, and source 'default' stays reachable where the design says so. The owed company's irreversible setting gets the same rule. This needs a test and a control: an untouched form on a USD company leaves USD with source unchanged.
(2) Re-naming the same currency after postings writes a change fact and keeps the stored source unless a person confirms it. That needs a test.
(3) Make the two duplicate controls kill different assertions, or merge them.
(4) Wording only.
Reviewer: Fable 5.2 (Critical; Mythos unavailable until Dec 15).
