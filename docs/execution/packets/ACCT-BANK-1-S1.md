# ACCT-BANK-1-S1 — import a bank statement for a company's bank account and match its lines to the books

Status: AMENDED (fix round 1; confirm read owed; full CI rides an integration train)
CI tier: full (pending)

Build mode, tier Critical (money, company isolation; `db/migrations/**`). Base `origin/main` `aae9fe1a0`. Brief: section 5 of
`audits/ACCOUNTING-STATUS.md` (`packet/ACCOUNTING-STATUS-1`), s1 only. Migration `0138_bank_statements.sql` (provisional, renumbered
at integration). No rung, operation or surface. Stops: none. Nothing posts to the journal. **For a shop owner:** bind your chequing
account to its cash account, load the bank's CSV (you name the columns) or OFX/QFX file; every line is kept exact to the cent,
repeats are flagged; confirm a match of a line to journal lines that add up exactly, end one with a reason, or withdraw a wrongly
imported statement and load it again. **S1 is the engine:** no screen offers it yet (owed, below); tests reach it via the gateway.

## Claims
1. Seven tables (`ledger_bank_accounts`, `_files`, `_file_bytes`, `_statements`, `_statement_lines`, `_matches`, `_match_lines`),
   tenant, environment and company keyed, RLS forced, no grant; definers are the only path, each scoping by the trusted tenant and
   a company-scoped grant. Accounts, files, bytes and lines are append-only; a statement changes only by its withdrawn columns,
   once (`bank.statementImmutable`); a match only by its end columns, once (`bank.matchImmutable`).
2. A bank account binds one active `cash` account of its company in one currency (`books_configure`); anything else refuses.
3. Import: the whole file is parsed by code first (amounts by string arithmetic to minor units; dates must exist; a bad record
   refuses with its number), its digest and currency reserved (`bank_import`; the file's currency, OFX CURDEF or the CSV's declared
   one, must be the bank account's own: `bank.currencyMismatch`), the exact bytes scanned (not clean: `bank.scanRefused`, nothing
   stored), and only the scanner login attaches them; only the reserving principal imports, only a file with attested bytes
   (`bank.fileNotScanned`). OFX/QFX 1.x and 2.x: a file that does not close its list and `</OFX>`, leaves a transaction unread or
   names no CURDEF is refused whole (`bank.invalidOfx`). A negative in a split column, or a sign inside parentheses, refuses.
4. Duplicates (15b): one live statement per file digest per company (refused at reserve and by a partial unique index); a line is
   its file and position, so same-day same-amount lines are all kept; a line equal in day, amount and reference to one of an
   earlier live statement is flagged, and overlapping live statements are listed.
5. Suggestions (15c): the company's journal lines on the bound account, same currency and side, within 0-62 days, in no live
   match; one exact line or up to four summing exactly. No date format is suggested when more than one fits the sample.
6. Confirm (`bank_match`, `journal_read`): one statement line, 1-50 journal lines of the same company, account, currency and side,
   summing exactly; one live match per statement line and per journal line (partial unique indexes, `bank.alreadyMatched`).
   Ending needs a reason; the row is kept. A matched source that writes again on the account shows `sourceChanged` (15d).
7. Withdraw (`bank_import`, owner ruling on fix 5): a statement with no live match (`bank.statementMatched`), with a reason; it and
   its lines stay, marked with who and when; it leaves matching (`bank.statementWithdrawn`), the unmatched list and both duplicate
   checks, so the corrected file imports again. The statement row is locked before the live-match check; confirm holds it FOR SHARE.
8. No path in this slice writes `ledger_entries` (asserted by count).

## Decisions (one line each)
- Design read: 2e, 15b-d, 16 (no mount, no kernel: parallel-safe), 17 applied. Three departures, for the orchestrator's yes at the
  confirm read (review 6b): 15a staging copies the 0107 reserve/scanner-attests pattern into two tables, not 0136 staging; 15a OFX
  was built although called over-built for s1; 15e, the finalized reconciliation record, moves to s2 (s1 keeps the OFX balance).
- 17: s1 adds no operation; when the Task lands, confirm, end and withdraw stay humanRequired; no owner preset found, owed with it.
- `permission.bank_import|bank_match` enter a catalog with the Task; tests hand-seed them (as 1a-i).
- `readImportCsv` gains an optional ceiling (default unchanged): 5000 records per statement, not 200.
- Lines are parsed by the gateway from the bytes it scans; the database checks digest, scan, reserver and currency, not the parse.
- Amounts use two decimals for every currency (review 6a): true today only because the stored currencies are CAD, EUR and USD.

## Controls (`test/evidence/ACCT-BANK-1-S1.expected-red.json`, 21; refusals removed die on "Missing expected rejection")
S1: `bank-company-lines|-candidates|-confirm` (two companies share account ids), `bank-grant`, `bank-duplicate-file` (now the
partial index), `bank-repeated-line`, `bank-one-live-journal-line|-statement-line`, `bank-exact-sum`. Fix round 1 below.

## Fix round 1 (Critical review FIX 6; orchestrator ruling 2026-12-11; controls `3f8127a0`, `8c2a71c4`; snapshot `a4bef433`)
- 1 scan gate `d306da81`: infected file stores nothing (`bank.scanRefused`); unscanned or another principal's reservation refused
  (`bank.fileNotScanned`); runtime denied `ledger_bank_store_scanned`. Control `bank-scan-verdict`.
- 2 cut-off OFX `b98faa98`: `bank-ofx-cut-off`, `bank-ofx-unread-transaction`. 4 signs `b98faa98`: `bank-split-negative`,
  `bank-signed-parentheses`. 3 currency `d306da81` (CURDEF required `b98faa98`): `bank-currency-account` (CSV and OFX cases).
- 5 withdraw `d306da81` (claim 7): `bank-withdraw-matched|-unmatched-list|-confirm|-reimport|-repeat`; date suggestion `b98faa98`:
  `bank-ambiguous-date-format`. 6 records: this commit. All 12 new controls and re-pointed `bank-duplicate-file` red and restored.

## Gates
- Local (Node 22): typecheck (both tsconfigs), eslint, prettier clean; `test:unit` 1321/1340 (the same 19 shallow-clone
  `git show <old sha>` failures); PostgreSQL `bank-statements` 23/23; snapshots regenerated (fresh-tenant unchanged), `check:schema`
  PASS; architecture green but repository-hygiene's matrix-lock timing test (unrelated). Full CI: not dispatched (train).

## Test it yourself
1. `node --import tsx --test test/unit/bank-statement-file.test.ts` (9 tests, seconds): `0.1 + 0.2` is exactly 30 cents; a cut-off
   OFX file and "-50.00" under Deposits are refused.
2. With Docker or the sandbox recipe: `node --import tsx --test test/postgres/bank-statements.test.ts` (about 3 minutes): two
   same-day $105.00 deposits stay two lines; the same file twice is refused, and accepted again once withdrawn; an infected file
   stores nothing; $300.00 matches $100 + $200 but not $100 alone; the other company's identical entry is never offered.
3. `node test/helpers/expected-red.mjs run --manifest test/evidence/ACCT-BANK-1-S1.expected-red.json` (about 45 minutes).

## Filed
- Owed for S1 to be usable from the screen: a Task on the company page (bind, upload with mapping, lines with suggestions, confirm,
  end, withdraw) through the operation gateway, its catalog permissions, `capability-children.ts` rows and the assistant preset (17).
  Owed for s2: adjustments, the reconciliation report and record (15e). A CSV running-balance column is not read.
- Read `minor_unit` from the bank account's currency before any currency other than CAD, EUR, USD is stored (review 6a).
- Review notes: statements readable with `journal_read` alone (Q1); no upload rate limit, unimported scanned reservations keep
  bytes, demo scanner accepted (Q3); lines flagged against a statement later withdrawn keep their flag (lines are immutable).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ACCT-BANK-1-S1","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"a4bef4332b8f4debca1519db5f4627bb778b8837","changedPaths":["db/migrations/0138_bank_statements.sql","db/schema.snapshot.json","package.json","packages/postgres-provider/src/bank-statement-file.ts","packages/postgres-provider/src/bank-statement-match.ts","packages/postgres-provider/src/bank-statements.ts","packages/postgres-provider/src/record-import-csv.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/ACCT-BANK-1-S1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/bank-statements.test.ts","test/unit/bank-statement-file.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/bank-statements.ts","name":"PostgresBankStatementGateway"},{"path":"packages/postgres-provider/src/bank-statement-file.ts","name":"parseMinorUnits"},{"path":"packages/postgres-provider/src/bank-statement-file.ts","name":"parseBankCsv"},{"path":"packages/postgres-provider/src/bank-statement-file.ts","name":"parseBankOfx"},{"path":"packages/postgres-provider/src/bank-statement-match.ts","name":"suggestMatches"},{"path":"packages/postgres-provider/src/bank-statement-file.ts","name":"suggestBankCsvMapping"}]}
```
