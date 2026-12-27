# INTERCO-REPORT-1 — All companies together: one income statement and one balance sheet

Status: CODE FINAL (waits for the code review)
CI tier: pending full
Branch `packet/INTERCO-REPORT-1` from `packet/BATCH-277` 7bcda422f3. Critical: money read across companies; one migration (0353, provisional), two functions that only read. No table, role, permission, ledger role, account kind or tax rule is new. No question is open.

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

## Figures held on PostgreSQL
Rental: 5,000.00 and 1,200.00; shop: 3,000.00 and 1,400.00, of it 500.00 rent paid for it by the step. Together 8,000.00, 2,600.00, 5,400.00; 500.00 taken out on each side, nothing owed. A fee of 300.00: the result stays 5,400.00, -300.00 on both lines, listed. The shop's side 50.00 lower: "800.00; 750.00: 50.00 CAD does not match", also as a line of the balance sheet, each direction by itself. Undone: every figure back; seen by month, April holds the undoing. A cost of 40.00 passed on as a cost: nothing taken out. 75.00 owed to a company not chosen stays.

## Tests and controls
`companies-together` 10 cases, `-rights` 8, `-clicks` 3 (Chromium; a phone and a small tablet too), unit `companies-together-page` 8. The tests were written beside the code, not pushed red before it; the controls show that they bite.
`test/evidence/INTERCO-REPORT-1.expected-red.json`, thirteen, each run red for its declared reason and restored: `ir1-every-company-asked`, `ir1-reports-right`, `ir1-right-ended`, `ir1-unread-not-named`, `ir1-closed-in-sign-in`, `ir1-one-currency`, `ir1-owed-taken-out`, `ir1-difference-named`, `ir1-fee-taken-out`, `ir1-undone-put-back`, `ir1-step-in-its-period`, `ir1-cost-passed-on`, `ir1-same-account`. The static check of all 8,088 is green; no older control moved.
Changed lists: `learn-tour` (one more "Show"), `golden-renders.json` (only the stylesheet's name).

## Gates (sandbox, Node 22.22.2, PostgreSQL 16)
- PostgreSQL, 0 failed: the three files above; `ledger-statements` 4, `ledger-intercompany` 12, `-gateway` 10, `intercompany-reversal-asset` 7, `tax-report-rights` 8, `result-report-clicks` 2, `company-budget-clicks` 1, `monthly-books-clicks` 1, `application-grants` 4 (counts with the file's own frame); `page-budget` 1; `migrations` 10 on a cluster that sorts by bytes, as GitHub's (3 red in `en_US` order, as ONE-SHOP-ROLE-1 found).
- All files of `test/unit`, `test/compiler` and `test/integration`, and the web contract: no red left. Red on the way and green when run again: three lists this packet had to follow; `performance-budget` 2 (busy machine, alone green); `language-coverage-recursion` (killed for memory, alone 5 of 5).
- Architecture: 460 of 466. The six need a real Docker or a user who is not root, for the orchestrator: the three "matrix pre-lock guard" / "matrix refuses to start when a recent planted container remains" tests, "matrix lock and legacy-process waits fail busy at their bounded deadline", "the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease".
- `check:schema` (353 migrations), types, eslint and prettier on touched files, boundaries, app release, `regen-shared --check`: green.
- **Not verified:** hosted CI; the fresh-tenant picture; a screen reader.

## Limits and filed
- Two ordinary papers between the companies count twice in "Together"; the page says so. At most 500 lines a statement and 500 steps to list; above that it refuses in words. Speed with many companies or a large ledger was not measured.
- A step with nothing else booked in its currency at the end is not listed (all of it is zero).
- No drill from an amount to its entries: the company's own statement has it.
- The page has no print layout of its own.

## Join
Migration 0353 (BUDGET-GROUPS-1 and ONE-SHOP-ROLE-1 use the number too: the controls name the file) and the shard 730 are provisional. The schema picture is made in the order of `C.utf8`, as on the base; the fresh-tenant picture was not made here.

## Test it yourself
1. Local demo as Manager: two companies with books, on each page "Set intercompany accounts" for the other. Book something in each, then "Post intercompany step".
2. On a company page open "Income statement", choose the days, then "All companies together" beside it; tick the other company, "Show".
3. Or `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/companies-together.test.ts` (100 seconds).
