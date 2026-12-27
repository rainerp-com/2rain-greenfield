# INTERCO-REPORT-1 — All companies together: one income statement and one balance sheet

Status: BUILDING
CI tier: pending full
Branch `packet/INTERCO-REPORT-1` from `packet/BATCH-277` 7bcda422f. Critical: money read across companies; one migration (0353, provisional), two functions that only read. No table, role, permission, ledger role, account kind or tax rule is new. No question is open.

## Exists and is reused
- `platform.ledger_statement_page` (0187): one company's statement. The new read CALLS it for each chosen company, so a company's column IS its own statement: same periods, same "Earnings not yet closed". It is not stated again.
- The pair's accounts and the linked steps (`ledger_intercompany_accounts`, `_transactions`, `_reversals`, 0185/0189).
- The right to open the statements, as `tax_report_access` (0318) asks it: the engine right AND the application's own "Read posted books", in that company, live, same release and epoch. The engine right alone also comes with closing the books and with steps between companies; it opens nothing here.
- NOT used: `ledger_read_consolidated_trial_balance` (0189). It is cumulative from the start of the books, knows no year, and asks only the engine right.

## New
| | |
|---|---|
| `platform.ledger_together_companies` | the companies whose statements this person may read |
| `platform.ledger_companies_together` | both statements of 2 to 50 companies, the pairs' accounts and the steps to take out, in ONE statement of the database, so one snapshot |
| `packages/postgres-provider/src/companies-together.ts` | adds the columns up in whole cents; asks the right again after the read |
| `apps/web/src/companies-together.ts`, `companiesTogetherBody`, `renderCompaniesTogether` | the page `/?companiesTogether`; a link beside the statements of the company page, only for who may read two companies or more |

Older doors that change: `record-inquiries.ts` / `renderRecordInquirySection` (the link), `app-server.ts` (the address), `composition-root.ts` (local demo only; closed in the real sign-in, as the tax report is). `ledger-statement-read.ts`: unchanged.

## Claims
1. Each company's column equals its own statement; "Together" is the sum of the columns and "Between the companies", for every line and total.
2. What two chosen companies owe each other on the pair's accounts is taken out whole. What the two sides do not agree on is a line of its own for each direction, in words, and never in another line. What is owed to a company that is not chosen stays.
3. A step whose two chosen accounts are an income and a cost is taken out of both, by the day of its entry, and listed; undone, it comes back. Two costs or two incomes cancel by themselves and are left. Ordinary papers are not known, and the page says so.
4. One line for several companies only when code, name and kind are the same.
5. One company that may not be read, is not there or is archived refuses the whole with the same words; it is never offered or named.
6. More than one currency among the chosen companies: refused by name before any figure is given.

## Decisions, one line each
- Both days must be chosen: companies may have different fiscal years, so no first day is guessed. The link carries the days of the statement it stands beside.
- A company whose books have not started is refused by name (it may be read, so it may be named).
- No download: the statements have none; the browser prints the page.

## Where neighbours meet
- BUDGET-GROUPS-1 gives the statements a line for each group of accounts; at the join this page can ask `ledger-groups.ts`, from the same rows. ONE-SHOP-ROLE-1: its right is not one of the two asked here, so the page stays closed. INTERCO-STOCK-1 and INTERCO-BILL-1 book on the pair's accounts, so claim 2 takes them out; an invoice's income and the bill's cost are not a step and need their link here.
