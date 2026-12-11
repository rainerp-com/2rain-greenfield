# ACCT-BANK-1-S1 — import a bank statement for a company's bank account and match its lines to the books

Status: AMENDED (built; full CI rides an integration train; Critical review owed)
CI tier: full (pending)

Build mode, tier Critical (money, company isolation; `db/migrations/**`). Base `origin/main` `aae9fe1a0`. Brief: section 5 of
`audits/ACCOUNTING-STATUS.md` (`packet/ACCOUNTING-STATUS-1`), s1 only. Migration `0138_bank_statements.sql` (provisional; STATEMENTS
and TAX-RETURN also hold 0138, renumbered at integration). No rung, operation or surface. Stops: none. Nothing posts to the journal.

**For a shop owner:** bind your chequing account to its cash account, load the bank's CSV (you name the date, amount and
description columns) or OFX/QFX file; every line is kept exact to the cent, repeats of an earlier statement are flagged. For each
line you see journal lines that could be it (same amount, or several adding up exactly), confirm one or end a wrong match with a
reason; the rest is listed unmatched. **S1 is the engine:** no screen offers it yet (owed, below); tests reach it via the gateway.

## Claims
1. Seven tables (`ledger_bank_accounts`, `_files`, `_file_bytes`, `_statements`, `_statement_lines`, `_matches`, `_match_lines`),
   tenant, environment and company keyed, RLS enabled and forced, no grant to any role; definers are the only path, each scoping by
   the trusted tenant and a company-scoped grant. Accounts, files, bytes, statements and lines are append-only; a match changes
   only by its end columns, once (`bank.matchImmutable`).
2. A bank account binds one active `cash` account of its company in one currency (`books_configure`); anything else refuses.
3. Import: the file is parsed whole by code first (`bank-statement-file.ts`: amounts by string arithmetic to minor units, more
   decimals than the currency or any other character refuses with the record number; dates must exist), its digest reserved
   (`bank_import`), the exact bytes scanned, and only the scanner login attaches them (`ledger_bank_store_scanned`); the statement
   references the scanned bytes by foreign key. CSV via the record-import reader with a column-mapping step; OFX/QFX 1.x and 2.x
   (about 70 lines, "if small" per the brief; 15a calls OFX over-built, it adds no table or permission).
4. Duplicates (amendment 15b): one statement per file digest per company (refused before scanning and by a unique key, also when
   reserved twice); a line is identified by its file and position, so same-day same-amount lines are all kept; a line equal in day,
   amount and reference to one of an earlier statement of the bank account is flagged with that line, and overlapping statements
   are returned and listed.
5. Suggestions (amendment 15c): journal lines of the company on the bound account, same currency, the side the money moved, within
   a window (0-62 days, default 7), in no live match; one exact line or up to four summing exactly, ranked.
6. Confirm (`bank_match` and `journal_read`): one statement line, 1-50 distinct journal lines of the same company, account, currency
   and side, summing exactly (`bank.sumMismatch`); at most one live match per statement line and per journal line, by partial unique
   indexes (`bank.alreadyMatched`, race-safe). Ending needs a reason; both sides become matchable; the row is kept.
7. A matched source that later writes another entry on the same account (a void or an edit) shows `sourceChanged` (15d).
8. No path in this slice writes `ledger_entries` (asserted by count).

## Decisions (one line each)
- Design read applied (`reviews/ACCOUNTING-STATUS-1-design-read.md`): 2e (claim is "no journal write"), 15a partly (the record-
  import CSV reader and its scanner-attests-bytes pattern are reused; its job tables are not, they bind a released Task and record
  ids), 15b, 15c, 15d, 15e (one migration; the finalized reconciliation record moves to s2, which owns the report and its closing
  balance; s1 stores the OFX ledger balance for it), 16 (no mount, no kernel: parallel-safe), 17 (below). Re-fetched at `8e4da021`:
  the new ACCT-TAX-RETURN-1 ruling touches amendments 5 and 18 only, not this slice.
- 17: s1 adds no operation, so `capability-children.ts` is unchanged and the assistant cannot reach import or confirmation; when
  the Task lands, confirm and end stay humanRequired. No owner-preset mechanism for assistant limits was found; owed with the Task.
- `permission.bank_import|bank_match` (`capability.bank_statements`) enter a catalog with the Task; tests hand-seed them (as 1a-i).
- `readImportCsv` gains an optional ceiling argument (default unchanged) so a statement may hold 5000 records, not 200.
- Migration not named `ledger_*`: statement dates are the bank's civil dates, outside the resolver pins. Shard 20 was over budget: 72.
- Lines are parsed by the gateway from the bytes it scans; the database checks the digest and the scan, not the parse.

## Controls (`test/evidence/ACCT-BANK-1-S1.expected-red.json`, 9, all PostgreSQL)
`bank-company-lines`, `bank-company-candidates`, `bank-company-confirm` (company scope; same account ids in two companies),
`bank-grant` (permission), `bank-duplicate-file`, `bank-repeated-line` (duplicate import), `bank-one-live-journal-line`,
`bank-one-live-statement-line` (one line, one match), `bank-exact-sum` (amount). Removed refusals die on node's
"Missing expected rejection". Local run at `9a0e650a`: 9/9 `MUTATION_RED`, restored green (18 passing).

## Gates
- Local (Node 22): typecheck (both tsconfigs), eslint, prettier clean. `test:unit` 1318/1337: the 19 failures are all
  `git show <old sha>` in this shallow clone, unrelated; the new unit file passes 6/6.
- PostgreSQL (sandbox recipe): `test/postgres/bank-statements.test.ts` 17/17 subtests.
- Architecture: repository-hygiene, test-reachability, module-press-law, ledger-journal-core green. `db/schema.snapshot.json`
  regenerated; the fresh-tenant snapshot did not change. Full CI: not dispatched (rides an integration train).

## Test it yourself
1. `node --import tsx --test test/unit/bank-statement-file.test.ts` (6 tests, seconds): `0.1 + 0.2` is exactly 30 cents; a CSV
   and an OFX file become lines; a 1.001 amount and 2026-02-30 are refused by record number.
2. With Docker or the sandbox recipe: `node --import tsx --test test/postgres/bank-statements.test.ts` (about 2 minutes): two
   same-day $105.00 deposits stay two lines; the same file twice is refused; a $300.00 deposit matches $100 + $200 but not $100
   alone; the other company's identical entry is never offered; a voided receipt shows its match as changed.
3. `node test/helpers/expected-red.mjs run --manifest test/evidence/ACCT-BANK-1-S1.expected-red.json` (about 25 minutes).

## Filed
- Owed for S1 to be usable from the screen: a Task on the company page (bind account, upload with the mapping step, line list
  with suggestions, confirm, end) through the operation gateway, its catalog permissions, `capability-children.ts` rows and the
  assistant preset (amendment 17). Owed for s2: adjustments, the reconciliation report and record (15e).
- A CSV running-balance column is not read (ambiguous order); the closing balance comes from OFX only.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ACCT-BANK-1-S1","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"9a0e650a6ae2765910f652363db343f6b3d53797","changedPaths":["db/migrations/0138_bank_statements.sql","db/schema.snapshot.json","package.json","packages/postgres-provider/src/bank-statement-file.ts","packages/postgres-provider/src/bank-statement-match.ts","packages/postgres-provider/src/bank-statements.ts","packages/postgres-provider/src/record-import-csv.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/ACCT-BANK-1-S1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/bank-statements.test.ts","test/unit/bank-statement-file.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/bank-statements.ts","name":"PostgresBankStatementGateway"},{"path":"packages/postgres-provider/src/bank-statement-file.ts","name":"parseMinorUnits"},{"path":"packages/postgres-provider/src/bank-statement-file.ts","name":"parseBankCsv"},{"path":"packages/postgres-provider/src/bank-statement-file.ts","name":"parseBankOfx"},{"path":"packages/postgres-provider/src/bank-statement-match.ts","name":"suggestMatches"}]}
```
