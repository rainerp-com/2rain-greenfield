# ME-1a HOME-CURRENCY — each company has a home currency, set at books start and frozen at its first entry

Status: AMENDED (fix round 3 done; full CI rides a train)
CI tier: pending full
Critical paths touched: `db/migrations/0141_ledger_home_currency.sql` (merge logged `unread`). Branch packet/ME-1a from origin/packet/TRAIN-3 @ 5ea65f0fd. Stops: none.

## Ownership (decided first, from the two design reads)
- MULTI-ENTITY read amendment 2 and GL-CLOSE-FX read amendment 9 both assign the column and `ledger.homeCurrencyFrozen`
  here ("one column, one owner"; FX-1 consumes it). D1: converts nothing (ADR-0093 unchanged); no rate read or stored.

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
5. The company page reads its record through `bookkeeping_company_get` (a read-model clone of the company get, same
   permission, no engine grant) stating the stored currency and its state (required/open/frozen/unavailable). It shows
   a "Home currency" fact; the Task's choice (CAD, EUR, USD) is required and starts at the stored one ("Choose home
   currency" when none; never "Not set", never a declared CAD); the Task is not offered once frozen or unreadable.
6. The company report (trial balance / GL detail) notes "Home currency X", or that it is owed and how to set it
   (`platform.ledger_report_home_currency`, under the report's own access check, runtime only; it also states `posted`).
Stock: nothing here moves stock; no unit invariant is owed.

## Decisions
- Omitted field keeps the stored currency before CAD, so a later books-start move never silently resets USD to CAD.
- Round 3 (orchestrator: the round-2 prefill waiver is not accepted): the page reads the stored currency as above.
  Record inquiries follow the clone's `companyRecord` to the company get, so the trial balance stays on the page.
  The read answers for an unprovisioned company (owed null -> required). The prefilled form now sends the stored
  currency: a no-op that keeps its source and records a homeCurrency fact (claim 3/4). withoutBooks (test helper)
  keeps a permission a kept query reads under; AI-COVERAGE row added; `choiceDefault` exported for the unit test.
- Round 2: no "person confirms the source" path is built; re-naming keeps the source and records the fact.
- SQL signatures unchanged (FX-1): only bodies of ledger_set_home_currency and ledger_apply_books_start changed.
- The owed company sets its currency through books start with its stored date (books start itself is not re-set).
- `home_currency_owed` flag instead of a NOT VALID check: the exception is explicit and cannot block close.
- Fixtures inserting a started company name `home_currency` and source 'default' (10 files, one line each).
- Pins that digest the authored app moved with the Task input (booking-slot replay, X9 root); lineage stays +1 entry.

## Review fix round (docs/execution/reviews/ME-1a-review.md, ruling 2026-12-11)
Round 1: s1a-ii controls on 0141; backfill pinned; 4-8 tests + controls. Round 2 (ME-1a-confirm.md): untouched form
keeps it, re-naming is a fact, any-case kills one subtest, claim 4 wording; its prefill waiver was not accepted.
Round 3 (ME-1a-confirm2.md ruling): 1 stored currency shown, required, read-only once posted + page test + 4 controls
(+1 rewritten), 0141:148 comment corrected; 2 every kill's `expected` is distinct file-wide (shared asserts split);
3 exact SQL re-name facts restored (renamed-is-a-fact now kills it too); 4 homeCurrencyRequired via the gateway.

## Controls (test/evidence/ME-1a.expected-red.json; all 17 run red and restored at 90302af60; each kill distinct)
- home-currency-frozen-at-first-entry, -backfill-never-guesses, -source-backfill, books-start-without-field-unchanged.
- home-currency-blank-keeps-stored, -any-case, -owed-set-through-books-start, -owed-is-shown (+ page test),
  -through-executor (TS), -untouched-keeps-source, -untouched-required, -renamed-is-a-fact (+ exact SQL facts).
- Round 3: home-currency-form-shows-stored (read model), -read-only-once-posted (0141 `posted`), -form-required,
  -task-withheld-once-frozen (workspace.ts, unit), -form-not-preselected (rewritten: no declared CAD).
- ACCOUNTING-1-s1a-ii on 0141: ledger-books-start-locked, ledger-op-prior/-revision/-policy (4/4 re-run at 90302af60).

## Gates (local, sandbox PostgreSQL 16, run at c1e3ffe92; 3dd2f7d04 + 90302af60 change a docstring and the manifest)
typecheck, eslint, prettier green; regen-shared --check current (CLASSIFIED 703); check:app-release green.
test:unit 1543/1543 (545 s); rental-customize-discovery 52/52 (94 s file, 90 s per-compile limit unchanged).
expected-red-live-target + ledger-journal-core (arch) 17/17; test:architecture not re-run in full (round 1: 364/370,
6 sandbox docker-matrix reds). PostgreSQL (fake-docker recipe): ledger-home-currency 10, ledger-books-by-hand 58,
ledger-report-reads 10, ledger-journal-core 41, migrations 10, application-grants 4, ledger-document-post 13,
open-item-posting 9. Snapshots: db/schema.snapshot.json regenerated (one line); fresh-tenant IDENTICAL.
expected-red: ME-1a 17/17 and s1a-ii 4/4 reproduced and restored on the head. Full CI: pending (rides a train).

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-home-currency.test.ts` — 10 pass.
2. New company page -> "Set books start": Home currency reads "Choose home currency" (required); choose USD, confirm.
   The page's Home currency fact says USD and the Task opens at USD (no "Not set"). Post a journal: the fact still
   says USD and "Set books start" is no longer offered (read-only).

## Filed
- FX-1 consumes this column, `home_currency_source` and `ledger.homeCurrencyFrozen`; it drops `homeCurrencyFixed`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ME-1a","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"90302af609863ae81bcf18b9d7e0618054e5a340","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/src/surface-composition.ts","db/migrations/0141_ledger_home_currency.sql","db/schema.snapshot.json","docs/execution/audits/AI-COVERAGE.md","packages/canonical-model/src/ledger-report.ts","packages/domain/src/app/builder.ts","packages/domain/src/bookkeeping/reports.ts","packages/domain/src/bookkeeping/workspace.ts","packages/postgres-provider/src/ledger-capability-executor.ts","packages/postgres-provider/src/ledger-report-read-model.ts","packages/runtime/src/record-inquiry.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/ledger-journal-core.test.ts","test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json","test/evidence/ME-1a.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/helpers/application-before-stock-count-workflow.ts","test/helpers/assert-composed-inventory.ts","test/postgres/billing-supply-posting.test.ts","test/postgres/hosted-card-collection.test.ts","test/postgres/ledger-books-by-hand.test.ts","test/postgres/ledger-document-post.test.ts","test/postgres/ledger-home-currency.test.ts","test/postgres/ledger-report-reads.test.ts","test/postgres/open-item-issue-confirmation.test.ts","test/postgres/open-item-payable-posting.test.ts","test/postgres/open-item-posting.test.ts","test/postgres/open-item-taxed-posting.test.ts","test/postgres/rental-invoice-journey.test.ts","test/postgres/workflow-engine-transition.test.ts","test/unit/inventory-definition.test.ts","test/unit/ledger-report.test.ts"],"symbols":[{"path":"packages/domain/src/bookkeeping/workspace.ts","name":"bookkeepingCompanyWorkspace"},{"path":"packages/postgres-provider/src/ledger-report-read-model.ts","name":"homeCurrencyNote"},{"path":"packages/domain/src/bookkeeping/reports.ts","name":"companyHomeCurrencyQuery"},{"path":"packages/runtime/src/record-inquiry.ts","name":"recordInquiries"},{"path":"apps/web/src/surface-composition.ts","name":"choiceDefault"}]}
```
