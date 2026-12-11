# ME-1a HOME-CURRENCY — each company has a home currency, set at books start and frozen at its first entry

Status: AMENDED (fix round done; full CI rides a train)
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
   a change after the first entry -> `ledger.homeCurrencyFrozen` (except the owed company's one setting); the owner
   naming the stored value records it as the owner's; a default never overwrites a source.
4. Books start takes optional `homeCurrency`: any case, stored uppercase; empty/missing keeps the stored one, else CAD
   (source 'default'); anything else refuses `ledger.unknownCurrency`. A field-less call keeps its input, digest
   (pinned), refusals and first fact; a change is a second fact `homeCurrency`.
5. The Task's Home currency is a choice (CAD, EUR, USD) defaulting to CAD, so the review shows it before confirm.
6. The company report (trial balance / GL detail) notes "Home currency X", or that it is owed and how to set it
   (`platform.ledger_report_home_currency`, under the report's own access check, runtime only).
Stock: nothing here moves stock; no unit invariant is owed.

## Decisions
- Omitted field keeps the stored currency before CAD, so a later books-start move never silently resets USD to CAD.
- The owed company sets its currency through books start with its stored date (books start itself is not re-set).
- `home_currency_owed` flag instead of a NOT VALID check: the exception is explicit and cannot block close.
- The UI always sends a currency (CAD preselected); a USD company moving books start must pick USD again, and the
  review shows it. Blank stays the API's "keep" (finding 6 ruling).
- Fixtures inserting a started company name `home_currency` and source 'default' (10 files, one line each).
- Pins that digest the authored app moved with the Task input (booking-slot replay, X9 root); lineage stays +1 entry.

## Review fix round (docs/execution/reviews/ME-1a-review.md, ruling 2026-12-11)
1/2 four ACCOUNTING-1-s1a-ii controls re-pointed at 0141 and re-run red; both backfill UPDATE controls pinned
unclassified; CLASSIFIED 699. 3 gates below. 4 test + control. 5 owed company via apply, gateway and executor + read
+ controls. 6 choice/case/typed refusal + architecture pin + control. 7 pinned digest + executor control. 8 source.

## Controls (test/evidence/ME-1a.expected-red.json; all 13 below run red and restored)
- home-currency-frozen-at-first-entry, home-currency-backfill-never-guesses (2 kills), home-currency-source-backfill.
- books-start-without-field-unchanged (+ owed company), home-currency-blank-keeps-stored, home-currency-any-case.
- home-currency-owed-set-through-books-start, home-currency-owed-is-shown, home-currency-through-executor (TS).
- ACCOUNTING-1-s1a-ii, now on 0141: ledger-books-start-locked, ledger-op-prior, ledger-op-revision, ledger-op-policy.

## Gates (local, sandbox PostgreSQL 16, fix round head c18bca641)
typecheck, eslint, prettier green; regen-shared --check current; check:app-release, check:demo-release green.
test:unit 1542/1542 (541 s). test:architecture 364/370: the 6 red are docker-matrix/lease tests (dependency-boundaries,
repository-hygiene, test-lock-observability) that fail identically on the unmodified packet tip in this sandbox;
expected-red-live-target + ledger-journal-core 17/17. PostgreSQL (fake-docker recipe), all green: ledger-home-currency
10, ledger-books-by-hand 55, ledger-report-reads 9, ledger-journal-core 41, migrations 10, application-grants 4,
ledger-cost-objects 5, stock-ledger-gates 7, stock-accounting-rails 18, workflow-engine-transition 7,
open-item-issue-confirmation 3, open-item-payable-posting 8, open-item-taxed-posting 10, open-item-posting 9,
ledger-document-post 13, billing-supply-posting 3, rental-invoice-journey 5, hosted-card-collection 1,
dispatch-exact-set-serving 2.
Snapshots: db/schema.snapshot.json regenerated; fresh-tenant full-replay regenerated, IDENTICAL.
expected-red run: 13/13 reproduced and restored. Full CI: pending (rides a train).

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-home-currency.test.ts` — 10 pass.
2. Company page -> "Set books start": date 2026-01-01, Home currency shows CAD; choose USD -> the review shows USD;
   confirm. The trial balance notes "Home currency USD". Post a journal; repeat with EUR -> `ledger.homeCurrencyFrozen`.

## Filed
- FX-1 consumes this column, `home_currency_source` and `ledger.homeCurrencyFrozen`; it drops `homeCurrencyFixed`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ME-1a","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"c18bca641b2c72ed89a0e258cf6bbe362b16eb8b","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","db/migrations/0141_ledger_home_currency.sql","db/schema.snapshot.json","packages/domain/src/bookkeeping/workspace.ts","packages/postgres-provider/src/ledger-capability-executor.ts","packages/postgres-provider/src/ledger-report-read-model.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/ledger-journal-core.test.ts","test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json","test/evidence/ME-1a.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/helpers/assert-composed-inventory.ts","test/postgres/billing-supply-posting.test.ts","test/postgres/hosted-card-collection.test.ts","test/postgres/ledger-books-by-hand.test.ts","test/postgres/ledger-document-post.test.ts","test/postgres/ledger-home-currency.test.ts","test/postgres/ledger-report-reads.test.ts","test/postgres/open-item-issue-confirmation.test.ts","test/postgres/open-item-payable-posting.test.ts","test/postgres/open-item-posting.test.ts","test/postgres/open-item-taxed-posting.test.ts","test/postgres/rental-invoice-journey.test.ts","test/postgres/workflow-engine-transition.test.ts","test/unit/inventory-definition.test.ts"],"symbols":[{"path":"packages/domain/src/bookkeeping/workspace.ts","name":"bookkeepingCompanyWorkspace"},{"path":"packages/postgres-provider/src/ledger-report-read-model.ts","name":"homeCurrencyNote"}]}
```
