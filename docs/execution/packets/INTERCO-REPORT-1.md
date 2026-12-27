# INTERCO-REPORT-1 — Several companies put together: the engine

Status: ENGINE BUILT, the screen waits for BOOKS-REPORT-1
CI tier: pending full

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The report block (`addReportRevision`) over a source this engine would list in `engine-sources.ts`; today NO: the source is not declared and no block reads several companies in one run.

Branch `packet/INTERCO-REPORT-1` from `packet/BATCH-277` 7bcda422f3. Critical: money read across companies; one migration (0353, provisional), two functions that only read. No table, role, permission, ledger role, account kind or tax rule is new.
Code review: ACCEPT at 24eee8f23 (`origin/claude/review-INTERCO-REPORT-1`, d38258e22), then **withdrawn for the page and its renderer** (note c813172fd9, `RULE-ZERO.md`: the brief was wrong to ask for a page). The page is taken out; the engine is what was accepted.

## What is here
| | |
|---|---|
| `platform.ledger_together_companies` | of these companies, those whose statements this person may read |
| `platform.ledger_companies_together` | both statements of 2 to 50 companies, the pairs' accounts and the steps to take out, in ONE statement of the database, so one snapshot |
| `packages/postgres-provider/src/companies-together.ts` | `offered` and `read`: adds up in whole cents, asks the right again after the read; answers figures or a named refusal |

- Each company's figures are `platform.ledger_statement_page` (0187), called, not stated again.
- The right is the statements' own, as `tax_report_access` (0318) asks it: the engine right AND "Read posted books", in every company, live, same release and epoch. NOT used: `ledger_read_consolidated_trial_balance` (0189: no year, engine right only).
- The one wiring: `composed-application-runtime.ts` holds the gateway. **It has no caller, so nobody sees these figures yet.**

## Claims
1. Each company's column equals its own statement; "together" is the sum of the columns and "between", for every line and total.
2. What two chosen companies owe each other on the pair's accounts is taken out whole. What the two sides do not agree on is kept apart, for each direction. What is owed to a company not chosen stays.
3. A step whose two chosen accounts are an income and a cost is taken out of both, by the day of its entry, and listed; undone, it comes back. Ordinary papers are not known.
4. One line for several companies only when code, name and kind are the same.
5. One company that may not be read, is not there or is archived refuses the whole, without saying which or why.
6. More than one currency: refused, with each company's currencies, before any figure.

## Owed before there is a screen
- **The catalogue entry is not made.** `engine-sources.ts` is not on this branch. It needs `companies: 'several'` (SMART-LIST-1 2ddd588d78); BOOKS-REPORT-1 has merged the earlier bbedd49c96, without it, and its record says a run reads one company. Taking the newer one brings batches no note asks for.
- The block must carry: several companies in one run; a column per company, "between" and "together"; each difference in words with its direction; the steps taken out; through when each company's books are closed (`closedThrough`).
- Sentences the page had, which a design must keep: only companies whose books you may read can be chosen. Only steps made with "Post intercompany step" are known; an invoice and a bill entered as ordinary papers count in both and stand twice. With nothing on the pair's accounts: unpaid invoices and bills between them are not seen here.
- Guards the page had, which the screen owes: one refusal in the same words and status for a company not readable, not there or a malformed address; "try again", not "not available", when the list fails; nothing open in the real sign-in until decided.

## Taken out, named
Page, address `/?companiesTogether`, link on the company page, button, stylesheet lines, local-demo wiring; `companies-together-clicks.test.ts`; the page's assertions in the rights and unit tests (unit file renamed `companies-together-sums`); controls `ir1-unread-not-named` and `ir1-closed-in-sign-in` (their code is gone).

## Figures held on PostgreSQL
Rental: 5,000.00 and 1,200.00; shop: 3,000.00 and 1,400.00, of it 500.00 rent paid for it by the step. Together 8,000.00, 2,600.00, 5,400.00; 500.00 taken out on each side. A fee of 300.00: the result stays 5,400.00. The shop's side 50.00 lower: 800.00 against 750.00, each direction by itself. Undone: every figure back; April holds the undoing. A cost of 40.00 passed on as a cost: nothing taken out. 75.00 owed to a company not chosen stays.

## Tests, controls, gates (sandbox, Node 22.22.2, PostgreSQL 16)
- `companies-together` 10 cases, `-rights` 8, unit `companies-together-sums` 5.
- `test/evidence/INTERCO-REPORT-1.expected-red.json`, eleven: `ir1-every-company-asked`, `ir1-reports-right`, `ir1-right-ended`, `ir1-one-currency`, `ir1-owed-taken-out`, `ir1-difference-named`, `ir1-fee-taken-out`, `ir1-undone-put-back`, `ir1-step-in-its-period`, `ir1-cost-passed-on`, `ir1-same-account`.
- On the tree without the page: the three files above 0 failed; all eleven controls run red for their declared reason and restored; types, eslint and prettier on touched files, boundaries, `regen-shared --check`, the static control check (8,086), `expected-red-live-target` and `repository-hygiene` (one red of the six below): green.
- **Not verified:** hosted CI. Architecture and migrations were last run before the page was taken out (460 of 466; the six need a real Docker or a user who is not root: the three "matrix pre-lock guard" / "recent planted container" tests, "matrix lock and legacy-process waits fail busy", "refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease").

## Limits and filed
- **Large books: the engine refuses where each statement alone still opens.** Measured (4 CPUs), 300 accounts and 50,000 two-line entries over two years in each company, no pairs or steps: one statement 0.2 to 0.6 s; the database function for 2 companies 2.3 to 2.5 s, 3: 3.4 to 5.0 s, 4: 4.6 to 5.8 s. Through the reader (2 s limit): 3 and 4 companies refused every time, 2 answered twice (1.1, 2.0 s) and refused once. No limit is raised.
- Filed: the screen's words for `narrow` must not propose "a shorter period" for a balance sheet. At most 500 lines a statement and 500 steps. A step with nothing else booked in its currency at the end is not listed.

## Join
Migration 0353 (BUDGET-GROUPS-1 and ONE-SHOP-ROLE-1 use the number too; controls name the file) and shard 730 are provisional. INTERCO-STOCK-1 books only on the pair's accounts, so claim 2 takes it out. INTERCO-BILL-1's invoice and bill stand on receivable and payable: NOT taken out yet; the join of batch 282 adds them. BUDGET-GROUPS-1's lines come from the same rows. ONE-SHOP-ROLE-1's right is not one of the two asked here.

## Test it yourself
`PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/companies-together.test.ts` (100 seconds). There is no screen to click.
