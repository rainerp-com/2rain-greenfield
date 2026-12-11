# ME-1a HOME-CURRENCY — each company has a home currency, set at books start and frozen at its first entry

Status: AMENDED (fix round 2 done; full CI rides a train)
CI tier: pending full
Critical paths touched: `db/migrations/0141_ledger_home_currency.sql` (merge logged `unread`). Branch packet/ME-1a from origin/packet/TRAIN-3 @ 5ea65f0fd. Stops: none.

## Ownership (decided first, from the two design reads)
- MULTI-ENTITY design read amendment 2: "ME-1a owns `ledger_companies.home_currency` and the one refusal name
  `ledger.homeCurrencyFrozen`; FX-1 consumes it". GL-CLOSE-FX design read amendment 9: "one column, one owner. If
  MULTI-ENTITY ME-1 lands first, consume its column and its refusal name and add nothing". Both assign it here.
- D1: home currency converts nothing (ADR-0093 unchanged), so it never needed D1 (ME amendment 4); D1 was in any case
  signed 2026-12-11 and both owner addenda say "ME-1a HOME-CURRENCY ... build it". No exchange rate is read or stored.

## Claims
1. `platform.ledger_companies` gains `home_currency` (FK), `home_currency_owed` and `home_currency_source`
   ('backfill' | 'owner' | 'default'; set iff a currency is). CHECK: a started company has a currency or is owed.
2. Backfill never guesses: one currency -> it; no entries -> CAD; two or more -> NULL and owed. Source 'backfill'.
3. One setter, `ledger_set_home_currency(company, currency, source)`: row FOR UPDATE, unknown -> `ledger.unknownCurrency`,
   a change after the first entry -> `ledger.homeCurrencyFrozen` (except the owed company's one setting); naming the
   stored value is a no-op that keeps its source (nobody confirmed it); a changed value records its source.
4. Books start takes optional `homeCurrency`: any case, stored uppercase; anything else refuses `ledger.unknownCurrency`.
   Missing keeps the stored one, else CAD (source 'default'). Present but empty/null (a form left untouched) keeps the
   stored one; with none stored (new or owed company) it refuses `ledger.homeCurrencyRequired`. A named currency is a
   second fact `homeCurrency`, even when it is the stored one. A field-less call keeps its attested input exactly
   (a test hashes that input against a pinned digest; it reads no stored digest), its refusals and its first fact.
5. The Task's Home currency is a choice (CAD, EUR, USD), optional, with nothing preselected: left Not set it sends no
   currency, so a USD company is never reset to CAD and its source never becomes 'owner' unasked.
6. The company report (trial balance / GL detail) notes "Home currency X", or that it is owed and how to set it
   (`platform.ledger_report_home_currency`, under the report's own access check, runtime only).
Stock: nothing here moves stock; no unit invariant is owed.

## Decisions
- Omitted field keeps the stored currency before CAD, so a later books-start move never silently resets USD to CAD.
- Round 2: the form cannot prefill the stored currency (the company page has no ledger read, like books start
  itself); "Not set" means keep it, the description says so, and the trial balance / GL notes show it.
- Round 2: no "person confirms the source" path is built; re-naming keeps the source and records the fact.
- SQL signatures unchanged (FX-1): only bodies of ledger_set_home_currency and ledger_apply_books_start changed.
- The owed company sets its currency through books start with its stored date (books start itself is not re-set).
- `home_currency_owed` flag instead of a NOT VALID check: the exception is explicit and cannot block close.
- Fixtures inserting a started company name `home_currency` and source 'default' (10 files, one line each).
- Pins that digest the authored app moved with the Task input (booking-slot replay, X9 root); lineage stays +1 entry.

## Review fix round (docs/execution/reviews/ME-1a-review.md, ruling 2026-12-11)
Round 1: four s1a-ii controls on 0141; backfill controls pinned; 4-8 tests + controls (see controls).
Round 2 (ME-1a-confirm.md ruling): 1 no preselect + untouched-form gateway test + homeCurrencyRequired + 3 controls;
2 re-naming after postings is a fact, source kept, test + control; 3 any-case now kills only the SQL subtest (the
executor test names USD); 4 claim 4 wording (digest pin).

## Controls (test/evidence/ME-1a.expected-red.json; all 17 below run red and restored)
- home-currency-frozen-at-first-entry, home-currency-backfill-never-guesses (2 kills), home-currency-source-backfill.
- books-start-without-field-unchanged (+ owed company), home-currency-blank-keeps-stored, home-currency-any-case.
- home-currency-owed-set-through-books-start, home-currency-owed-is-shown, home-currency-through-executor (TS).
- home-currency-untouched-keeps-source, home-currency-untouched-required, home-currency-renamed-is-a-fact,
  home-currency-form-not-preselected (unit, workspace.ts).
- ACCOUNTING-1-s1a-ii, now on 0141: ledger-books-start-locked, ledger-op-prior, ledger-op-revision, ledger-op-policy.

## Gates (local, sandbox PostgreSQL 16, run at ebfcca59b; head 7eae32a6b adds one test comment)
typecheck, eslint, prettier green; regen-shared --check current (CLASSIFIED 702); check:app-release, demo-release green.
test:unit 1543/1543 (512 s; full history fetched: a shallow clone reds 21 git-show tests); rental-customize-discovery
52/52 (94 s file, 90 s per-compile limit unchanged). expected-red-live-target + ledger-journal-core (arch) 17/17.
test:architecture not re-run in full this round (round 1: 364/370, 6 sandbox docker-matrix reds). PostgreSQL
(fake-docker recipe): ledger-home-currency 10, ledger-books-by-hand 57, ledger-report-reads 9, ledger-journal-core 41,
migrations 10 (one red while sharing the CPU with the control run; green alone), application-grants 4,
ledger-document-post 13, open-item-posting 9. Snapshots: db/schema.snapshot.json regenerated; fresh-tenant IDENTICAL.
expected-red run on the head: 17/17 reproduced and restored. Full CI: pending (rides a train).

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-home-currency.test.ts` — 10 pass.
2. Company page -> "Set books start": date 2026-01-01, Home currency Not set -> `ledger.homeCurrencyRequired`; choose
   USD, confirm. Move books start leaving it Not set: the trial balance still notes "Home currency USD". Post a
   journal; repeat with EUR -> `ledger.homeCurrencyFrozen`.

## Filed
- FX-1 consumes this column, `home_currency_source` and `ledger.homeCurrencyFrozen`; it drops `homeCurrencyFixed`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ME-1a","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"7eae32a6b50b5843e342c49dee67a3b028dddbab","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","db/migrations/0141_ledger_home_currency.sql","db/schema.snapshot.json","packages/domain/src/bookkeeping/workspace.ts","packages/postgres-provider/src/ledger-capability-executor.ts","packages/postgres-provider/src/ledger-report-read-model.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/ledger-journal-core.test.ts","test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json","test/evidence/ME-1a.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/helpers/assert-composed-inventory.ts","test/postgres/billing-supply-posting.test.ts","test/postgres/hosted-card-collection.test.ts","test/postgres/ledger-books-by-hand.test.ts","test/postgres/ledger-document-post.test.ts","test/postgres/ledger-home-currency.test.ts","test/postgres/ledger-report-reads.test.ts","test/postgres/open-item-issue-confirmation.test.ts","test/postgres/open-item-payable-posting.test.ts","test/postgres/open-item-posting.test.ts","test/postgres/open-item-taxed-posting.test.ts","test/postgres/rental-invoice-journey.test.ts","test/postgres/workflow-engine-transition.test.ts","test/unit/inventory-definition.test.ts","test/unit/ledger-report.test.ts"],"symbols":[{"path":"packages/domain/src/bookkeeping/workspace.ts","name":"bookkeepingCompanyWorkspace"},{"path":"packages/postgres-provider/src/ledger-report-read-model.ts","name":"homeCurrencyNote"}]}
```
