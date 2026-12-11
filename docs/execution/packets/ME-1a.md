# ME-1a HOME-CURRENCY — each company has a home currency, set at books start and frozen at its first entry

Status: BUILT (review owed; full CI rides a train)
CI tier: full (pending)
Critical paths touched: `db/migrations/0141_ledger_home_currency.sql` (merge logged `unread`). Branch packet/ME-1a from origin/packet/TRAIN-3 @ 5ea65f0fd. Stops: none.

## Ownership (decided first, from the two design reads)
- MULTI-ENTITY design read amendment 2: "ME-1a owns `ledger_companies.home_currency` and the one refusal name
  `ledger.homeCurrencyFrozen`; FX-1 consumes it". GL-CLOSE-FX design read amendment 9: "one column, one owner. If
  MULTI-ENTITY ME-1 lands first, consume its column and its refusal name and add nothing". Both assign it here.
- D1: home currency converts nothing (ADR-0093 unchanged), so it never needed D1 (ME amendment 4); D1 was in any case
  signed 2026-12-11 and both owner addenda say "ME-1a HOME-CURRENCY ... build it". No exchange rate is read or stored.

## Claims
1. `platform.ledger_companies` gains `home_currency` (FK `ledger_currencies`, nullable) and `home_currency_owed`; CHECK
   `books_start IS NULL OR home_currency IS NOT NULL OR home_currency_owed`. No silent DEFAULT.
2. Backfill never guesses: entries in exactly one currency -> that currency; no entries -> CAD; entries in two or more
   currencies -> NULL and owed (the owner sets it once). An existing tenant's default company (CAD entries) is CAD.
3. One setter, `north_star_internal.ledger_set_home_currency`: company row FOR UPDATE (as the books-start setter), unknown
   currency refuses `ledger.unknownCurrency`, the stored value is a no-op, a change once the company has an entry refuses
   `ledger.homeCurrencyFrozen` (except the owed company's one setting). Executable only by its owner (the definers).
   The books-start setter keeps its refusals and leaves CAD on a company that has none (its direct callers).
4. Books start takes optional `homeCurrency` (empty/missing: the stored one, else CAD). A call without it is unchanged:
   same accepted input and grant digest (the input bytes are the caller's), same refusals in the same order, same first
   change fact; a change of home currency is a second fact `homeCurrency`.
5. The "Set books start" Task has an optional "Home currency" input (release lineage grows one entry, no re-baseline).
Stock: nothing here moves stock; no unit invariant is owed.

## Decisions
- Omitted field keeps the stored currency before CAD, so a later books-start move never silently resets USD to CAD.
- The owed company sets its currency through books start with its stored date (books start itself is not re-set);
  no second operation, so no new permission, capability child or grant path.
- `home_currency_owed` flag instead of a NOT VALID check: the exception is explicit and cannot block close.
- Test fixtures that insert a started company row directly now name `home_currency` (10 files, one line each).
- Pins that digest the authored app moved with the new Task input: booking-slot replay digests, the X9 release root,
  the company page's bindings (assert-composed-inventory, ledger-journal-core architecture test).

## Controls (test/evidence/ME-1a.expected-red.json)
- home-currency-frozen-at-first-entry -> claim 3 (kills two subtests of ledger-home-currency).
- home-currency-backfill-never-guesses -> claim 2 (two-currency company not auto-filled).
- books-start-without-field-unchanged -> claim 4 (after an entry a call without the field still refuses booksStartLocked).

## Gates (local, sandbox PostgreSQL 16)
typecheck, eslint, prettier (whole tree) green; `regen-shared --check` current; test-reachability (shard budget) 20/20.
test:unit 1542/1542 (526 s). rental-customize-discovery 52/52; steps 48/49/50 21.6/21.5/42.0 s vs base 21.7/22.9/44.0 s
(90 s limit and 1 GB heap untouched). check:app-release and check:demo-release green (lineage +1 entry, no re-baseline).
PostgreSQL (fake-docker recipe), all green: ledger-home-currency 8 (3 s; shard 64, est. 30), ledger-books-by-hand 52
(49 s, est. 45 kept: the two new subtests take 0.09 s), ledger-journal-core 41, migrations 10, application-grants 4,
ledger-report-reads 8, ledger-cost-objects 5, stock-ledger-gates 7, stock-accounting-rails 18, dispatch-exact-set-serving 2,
workflow-engine-transition 7, open-item-issue-confirmation 3, open-item-payable-posting 8, open-item-taxed-posting 10,
ledger-document-post 13, billing-supply-posting 3, rental-invoice-journey 5, open-item-posting 9, hosted-card-collection 1.
Not run locally: the other users of test/helpers/assert-composed-inventory.ts (module-runtime, inventory-*, stock-serializer,
request-runtime-view, module-storage-transition) — the helper gained one expected binding; full CI on the train covers them.
Snapshots: db/schema.snapshot.json regenerated; fresh-tenant full-replay snapshot regenerated, IDENTICAL.
expected-red run: 3/3 reproduced and restored (107 s). Full CI: pending (rides a train).

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-home-currency.test.ts` — 8 pass.
2. Company page -> "Set books start": date 2026-01-01, Home currency USD -> confirmed; the change shows booksStart and
   homeCurrency. Post a journal, then repeat with EUR and the same date -> refused `ledger.homeCurrencyFrozen`.

## Filed
- FX-1 consumes this column and `ledger.homeCurrencyFrozen`; it drops its own `homeCurrencyFixed` (orchestrator confirms).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ME-1a","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"92e05f6fcc84dc4653b967108e308a0dcdf080d8","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","db/migrations/0141_ledger_home_currency.sql","db/schema.snapshot.json","packages/domain/src/bookkeeping/workspace.ts","packages/postgres-provider/src/ledger-capability-executor.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/ledger-journal-core.test.ts","test/evidence/ME-1a.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/helpers/assert-composed-inventory.ts","test/postgres/billing-supply-posting.test.ts","test/postgres/hosted-card-collection.test.ts","test/postgres/ledger-books-by-hand.test.ts","test/postgres/ledger-document-post.test.ts","test/postgres/ledger-home-currency.test.ts","test/postgres/open-item-issue-confirmation.test.ts","test/postgres/open-item-payable-posting.test.ts","test/postgres/open-item-posting.test.ts","test/postgres/open-item-taxed-posting.test.ts","test/postgres/rental-invoice-journey.test.ts","test/postgres/workflow-engine-transition.test.ts","test/unit/inventory-definition.test.ts"],"symbols":[{"path":"packages/domain/src/bookkeeping/workspace.ts","name":"bookkeepingCompanyWorkspace"}]}
```
