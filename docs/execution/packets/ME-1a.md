# ME-1a HOME-CURRENCY — each company has a home currency, set at books start and frozen at its first entry

Status: AMENDED (fix round 4 done; full CI rides a train)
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
- Round 3 (round-2 prefill waiver not accepted): the page reads the stored currency; inquiries follow the clone's
  `companyRecord`; unprovisioned -> required; the prefilled form sends the stored one (no-op, keeps source, a fact).
  withoutBooks keeps a permission a kept query reads under; AI-COVERAGE row added; `choiceDefault` exported.
- Rounds 1-3 (review, confirm, confirm2): s1a-ii controls; backfill pinned; untouched form keeps it; re-naming is a
  fact, no "person confirms" path; stored currency shown, required, read-only once posted; distinct kills.
- SQL signatures unchanged (FX-1): only bodies of ledger_set_home_currency and ledger_apply_books_start changed.
- The owed company sets its currency through books start with its stored date (books start itself is not re-set).
- `home_currency_owed` flag instead of a NOT VALID check: the exception is explicit and cannot block close.
- Fixtures inserting a started company name `home_currency` and source 'default' (10 files, one line each).
- Pins that digest the authored app moved with the Task input (booking-slot replay, X9 root); lineage stays +1 entry.

## Fix round 4 (ME-1a-confirm3.md ruling)
1. app.compiled.json: base 5ea65f0fd's 4 entries recompiled by compile-app-release.ts -> 5 (base +1; was 6). No hand edit.
2. ledger-report-reads "a reader without journal_read sees the home currency unavailable and is not offered the
   books-start Task" (page: fact '—', no Task) + unit assertion via taskConditionsHold; two controls below.
3-5. Recorded, no change: books_configure without journal_read sees no Task (now tested; role presets give both); the
   page waits on one ledger read (a timeout fails the page); each page books start carries a homeCurrency X -> X fact.
   The owed company's page state stays by trace. Round-4 commits lack the `Packet:` trailer (pushed; not rewritten).

## Controls (test/evidence/ME-1a.expected-red.json; 19; each kill distinct)
- home-currency-frozen-at-first-entry, -backfill-never-guesses, -source-backfill, -blank-keeps-stored, -any-case,
  -owed-set-through-books-start, -owed-is-shown, -through-executor (TS), -untouched-keeps-source, -untouched-required,
  -renamed-is-a-fact; books-start-without-field-unchanged.
- Round 3: home-currency-form-shows-stored (read model), -read-only-once-posted (0141 `posted`), -form-required,
  -task-withheld-once-frozen (workspace.ts, unit), -form-not-preselected (rewritten: no declared CAD).
- Round 4 (red and restored at 3a469913e with the 6 report-reads/unit controls, 8/8): home-currency-unavailable-
  without-journal-read (read model :270 -> 'required'), -task-withheld-unavailable (workspace.ts condition removed).
- ACCOUNTING-1-s1a-ii on 0141: ledger-books-start-locked, ledger-op-prior/-revision/-policy (4/4 re-run at 90302af60).

## Gates (round 4, local, sandbox PostgreSQL 16, at 3a469913e)
typecheck, eslint, prettier green; regen-shared --check current; check:app-release green; check-records: RANGE_UNOWNED (no trailer).
test:unit 1543/1543 (636 s); expected-red-live-target + ledger-journal-core (arch) 17/17. PostgreSQL (fake-docker):
ledger-home-currency 10, ledger-books-by-hand 58, ledger-report-reads 11, ledger-journal-core 41, migrations 10,
application-grants 4, ledger-document-post 13, open-item-posting 9, billing-supply-posting 3, hosted-card-collection 1,
open-item-issue-confirmation 3, -payable-posting 8, -taxed-posting 10, rental-invoice-journey 5, workflow-engine-trans.
7. Snapshots: fresh-tenant regenerated IDENTICAL; db/schema.snapshot.json unchanged. Full CI: pending (rides a train).

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-home-currency.test.ts` — 10 pass.
2. New company page -> "Set books start": Home currency reads "Choose home currency" (required); choose USD, confirm.
   The fact says USD, the Task opens at USD (no "Not set"); after a journal "Set books start" is gone (read-only).

## Filed
- FX-1 consumes this column, `home_currency_source` and `ledger.homeCurrencyFrozen`; it drops `homeCurrencyFixed`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ME-1a","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"3a469913ec31016d964db6d0871d3a866dcc6a15","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/src/surface-composition.ts","db/migrations/0141_ledger_home_currency.sql","db/schema.snapshot.json","docs/execution/audits/AI-COVERAGE.md","packages/canonical-model/src/ledger-report.ts","packages/domain/src/app/builder.ts","packages/domain/src/bookkeeping/reports.ts","packages/domain/src/bookkeeping/workspace.ts","packages/postgres-provider/src/ledger-capability-executor.ts","packages/postgres-provider/src/ledger-report-read-model.ts","packages/runtime/src/record-inquiry.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/ledger-journal-core.test.ts","test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json","test/evidence/ME-1a.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/helpers/application-before-stock-count-workflow.ts","test/helpers/assert-composed-inventory.ts","test/postgres/billing-supply-posting.test.ts","test/postgres/hosted-card-collection.test.ts","test/postgres/ledger-books-by-hand.test.ts","test/postgres/ledger-document-post.test.ts","test/postgres/ledger-home-currency.test.ts","test/postgres/ledger-report-reads.test.ts","test/postgres/open-item-issue-confirmation.test.ts","test/postgres/open-item-payable-posting.test.ts","test/postgres/open-item-posting.test.ts","test/postgres/open-item-taxed-posting.test.ts","test/postgres/rental-invoice-journey.test.ts","test/postgres/workflow-engine-transition.test.ts","test/unit/inventory-definition.test.ts","test/unit/ledger-report.test.ts"],"symbols":[{"path":"packages/domain/src/bookkeeping/workspace.ts","name":"bookkeepingCompanyWorkspace"},{"path":"packages/postgres-provider/src/ledger-report-read-model.ts","name":"homeCurrencyNote"},{"path":"packages/domain/src/bookkeeping/reports.ts","name":"companyHomeCurrencyQuery"},{"path":"packages/runtime/src/record-inquiry.ts","name":"recordInquiries"},{"path":"apps/web/src/surface-composition.ts","name":"choiceDefault"}]}
```
