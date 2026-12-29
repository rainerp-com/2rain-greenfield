# LEDGER-FILE-1 — an accountant takes the ledger along

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Lane 2026-12-27, `packet/LEDGER-FILE-1` from `packet/BATCH-277` `b0bd41a23` (after `0242b9823`). Critical by content only in what it shows. Migration 0353 (provisional; INTERCO-REPORT-1 may take the number too). No new role, permission, ledger role, account or tax rule. Nothing posts. No question is open.

## Joined in batch 282: the engine only (RULE ZERO)
Migration 0381 (0353 in the lane). In: 0381, `ledger-file-read.ts` with both reads (`whole`, and `detail`, all lines of an account in one read), its part of the report read models, `csvSheet`. Nothing calls the reads yet; “Download the whole ledger” becomes one act of the shared catalogue in batch 283.
Out: the “Download” links, `/?wholeLedger`, `apps/web/src/ledger-file.ts` (the file's words and headings), reading a report page by page (`wholeInquiry`), the wiring in `composition-root.ts`. All of it stands at f0171c9f6.
Tests ask the engine itself: `ledger-file` 13 cases (new: only “own result” gets nothing), `ledger-account-lines` 6 (was `ledger-page-files`), unit `csv-sheet` 2. Control `lf-changed-between-pages` left with its code; `lf-broken-off` now holds the reader's half. What is said below of pages and links is the lane's own state.

## What exists and is reused
- `csvCell` (`list-declaration.ts`): a cell that begins with = + - @, a tab or a return gets an apostrophe. It takes every cell for text, so -5.00 would become '-5.00. `taxReportCsv` had its own rule for that. It now stands beside `csvCell` as `csvSheet`: a plain figure (`-?digits.digits`) stays a number, all else goes through `csvCell`. The tax report and every file here use it; both sides are tested.
- The five ledger reports (`ledger-report-read-model.ts`), `cash-flow-read.ts`, `open-accounts.ts`: read as they are, with their rights.

## What is new
1. **"Download"** on the trial balance, the ledger of an account, the income statement (with its budget, by shop, and the lines behind one amount), the balance sheet, the cash flow statement, who owes us, what we owe and one account's statement. The same address with `export=csv`: the page is read again, so rights, company, days, currency and shop are the page's. A report of several pages is read to its end; when the books change between two pages all is read again, three times at most, then refused in words.
2. **"Download the whole ledger"** beside the trial balance: from, through. For each currency and account: opening balance, each line (day, entry number, journal, words, what it came from, debit, credit, running balance), closing balance. One REPEATABLE READ snapshot, 2,000 lines at a time, sent as they are read. The lines are added up against the closing balance the database worked out apart; if they do not reach it, nothing is sent, or a file already begun is broken off and the browser says that it failed.
3. **Refused in words, before the first byte:** more than 50,000 lines (with the last day that fits); days of two financial years (income and cost start again at 0.00, so no closing balance would be the trial balance's); two files being made already.

## Doors and functions
- New: `platform.ledger_file_accounts`, `platform.ledger_file_lines` (0353, read only, EXECUTE for the runtime login, behind `ledger_report_access` like 0106 and 0187) and the inner `ledger_readable_types`; `ledger-file-read.ts`; `apps/web/src/ledger-file.ts`; the address `/?wholeLedger=csv&company=...`.
- Changed: `record-inquiries.ts` (reads to the end), `recordInquiryContent`, `openAccountsBody`, `cashFlowPage`, `app-server.ts` (one route), `tax-report.ts` (`csvSheet`). A report's table says whether it goes on on the next page (`paged`); the cells of a journal line come from one function for page and file.
- The ledger of an account takes its lines from `ledger_file_lines` in one read and holds them against the page's own totals: page by page, 500 lines took 7 s, now 1 s.
- **Rights:** the whole ledger asks the application's own trial balance for this company, then the database at every part, and once more live at the end. The lists behind "who owes us" ask no export right of their own today (only a grouped report does, `canExport`), so none is asked. A document's name and words are read through its own list as the person; what they may not read, or what was put away, is "Withheld". Another company, a company that is not there and a missing right read the same: "Report unavailable".
- **Closed in the real sign-in:** `pilot-composition-root.ts` does not compose `ledgerFiles`; without it no page has a Download and the address opens nothing. No change kind is added, so `staff_member_closed_part` stays.

## Figures held by hand
Rental company: 105.00, 7.00 in, 112.00, on the page's file and in the whole ledger. Repair shop: a March of 132 entries, debits equal credits to the cent in CAD and in USD apart, every closing balance the trial balance's, 500.00 of the year before under "Prior years' earnings". A ledger of 120 lines (three pages) and a trial balance of 64 rows are whole. An entry posted after the third part of a file is wholly out, and wholly in the next one.

## Controls (`test/evidence/LEDGER-FILE-1.expected-red.json`), all ten red and restored at `d9c505aeb`
`lf-trial-balance-right`, `lf-balances-gate`, `lf-lines-gate`, `lf-document-type-hidden`, `lf-document-put-away`, `lf-lines-reach-closing`, `lf-too-many-refused`, `lf-broken-off`, `lf-changed-between-pages`, `lf-detail-reaches-totals`. Older: `t8-minus-stays-a-number` follows its line into `list-declaration.ts`, red and restored.

## Gates (sandbox PostgreSQL 16, Node 22.24.0; the pinned 22.22.2 was not installed)
- PostgreSQL, none red: `ledger-file` 12, `ledger-page-files` 10, `ledger-report-reads` 8, `ledger-statements` 4, `cash-flow` 6, `open-accounts` 22, `tax-report` 15, `tax-report-rights` 8, `monthly-books-clicks` 1.
- Unit, integration and compiler files that name a changed file: 148 files, 2,277 cases; 3 red, all in `zone-data-entries`, red on the base too (they want the pinned Node).
- Architecture, 48 files: green but `repository-hygiene` 1, `dependency-boundaries` 3 (red on the base here too: they need Docker) and `test-lock-observability` 2 (need a user that is not root; not run on the base). `ledger-journal-core` found a cast to a date in 0353; it is gone.
- Typecheck, eslint and prettier on touched files, `check:boundaries`, `check:app-release`, `regen-shared --check`, `pack-postgres-shards --check`, `expected-red validate`.
- **For the orchestrator:** `check:schema` and `migrations` 1, 8 and 9 are red here on the base too: this machine sorts the two `attest_booking_approval` the other way round. `db/schema.snapshot.json` keeps the base's order, which GitHub accepted, and holds only the three new functions more. Please run the snapshot check there.
- Measured: 50,000 lines of 25,000 documents in 6.7 s (4.4 MB), a month of 6,000 lines in 0.7 s, one account of 1,500 lines in 2.1 s.

## Where neighbours meet it
- BUDGET-GROUPS-1: its group rows are rows of the report's own tables, so they stand in the file at the join without a change here. The "Difference" column holds words, as on the page.
- INTERCO-REPORT-1: its page can use `inquiryCsv` for its tables. Both may take 0353: one is renumbered.

## Review and join
Code review: ACCEPT at `9c7c79897` (`origin/claude/review-LEDGER-FILE-1`, `e18585512`), nothing blocking. For the join: 0353 becomes the next free number, also in the four controls and the snapshot; INTERCO-REPORT-1's `section.statement` stands before `if (!open) continue;`; "Account totals" stays the first table of the ledger with its columns in this order; whatever hides an account or a line on a ledger page must do so in the two functions of 0353 too.

## Filed
- From the review: the two places for a whole-ledger file are for the whole process, one for each person before it opens in the real sign-in; a text with a semicolon is not quoted for spreadsheets that separate by it (all older files too); account code 0100 reads as 100 in a spreadsheet.
- An account with more than about 3,300 lines in the chosen days says "Narrow the filter" on its page, as before, and has no file; the whole ledger holds it.
- Bank deposits and other entries without a document have no words of their own in the file; the page shows a dash.
- A company with accounts that never moved: they have no currency and are not in the whole ledger.
- Not tested: the file of the statement by shop and of the lines behind one of its amounts (the same path as the others), a slow connection.

## Test it yourself
Local demo as Manager, a company with books, "Trial balance", then "Download" or, with a first and last day, "Download the whole ledger". Open the file in a spreadsheet: the sum of Debit equals the sum of Credit. Or `node --import tsx --test test/postgres/ledger-file.test.ts` (75 s).
