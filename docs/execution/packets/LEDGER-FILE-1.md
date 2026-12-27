# LEDGER-FILE-1 — an accountant takes the ledger along

Status: BUILDING
CI tier: pending full
Lane 2026-12-27, `packet/LEDGER-FILE-1` from `packet/BATCH-277` `b0bd41a23` (after `0242b9823`). Critical by content only in what it shows. Migration 0353 (provisional; INTERCO-REPORT-1 may take the number too). No new role, permission, ledger role, account or tax rule. Nothing posts. No question is open.

## What exists and is reused
- `csvCell` (`list-declaration.ts`): a cell that begins with = + - @, a tab or a return gets an apostrophe. `taxReportCsv` had its own rule beside it: a plain number stays a number, all else goes through `csvCell`. That rule moves beside `csvCell` as `csvSheet`, and every file here and the tax report use it.
- The five ledger reports (`ledger-report-read-model.ts`), `cash-flow-read.ts`, `open-accounts.ts`: read as they are, with their rights. The visible-source rule of 0106.

## What is new
1. **"Download"** on the trial balance, the ledger of an account, the income statement (with its budget, by shop, and the lines behind one amount), the balance sheet, the cash flow statement, who owes us, what we owe and one account's statement. The same address with `export=csv`: the page is read again, so its rights, company, days, currency and shop are the page's. A report of several pages is read to its end; when the books change between two pages it is read again from the start, three times at most, then refused in words.
2. **"Download the whole ledger"** beside the trial balance: from, through. For each currency and account: opening balance, each line, closing balance. One REPEATABLE READ snapshot, in parts, sent as they are read. The running balance is added up line by line and must reach the closing balance the database worked out apart; if not, the connection is broken off and the browser says the download failed.
3. Limits, refused in words before the first byte: 50,000 lines, with the last day that would fit; days of two financial years (income and cost start again at 0.00, so no closing balance would be that of the trial balance).

## Doors and functions
- New: `platform.ledger_file_accounts`, `platform.ledger_file_lines` (0353, read only, EXECUTE for the runtime login, behind `ledger_report_access` like 0106 and 0187), one inner function for the readable types; `ledger-file-read.ts`; `apps/web/src/ledger-file.ts`; the address `/?wholeLedger=csv&company=…`.
- Changed: `recordInquiryContent` (the link), `record-inquiries.ts` (reads to the end), `renderOpenAccounts`, `cashFlowPage`, `app-server.ts` (one route), `tax-report.ts` (uses `csvSheet`). A table of a report says whether it is the paged one (`paged`).
- Rights: the whole ledger asks the application's own trial balance for this company first, then the database at every part, and once more live at the end. The lists behind "who owes us" ask no export right of their own today, so none is asked. What a document is called and its words are read through its own list as the person; what they may not read is "Withheld".
- Closed in the real sign-in: `pilot-composition-root.ts` does not compose `ledgerFiles`, and without it no page has a Download and the address is unknown. No change kind is added, so `staff_member_closed_part` stays.

## Where neighbours meet it
- BUDGET-GROUPS-1: its group rows are rows of the report's own tables, so they are in the file at the join without a change here.
- INTERCO-REPORT-1: its page can call the same `inquiryCsv` for its tables. Both add a migration: one is renumbered.
