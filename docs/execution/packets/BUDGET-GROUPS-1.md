# BUDGET-GROUPS-1 — A line for each group of accounts in the statements, the budget and the report by shop

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
**Read this first: depreciation in the company of TASKS-BOOKS.** There account 6200 has the kind “other expense”, chosen only because two accounts of the kind “expense” stop every bill (its F2). So that company reads Operating expenses 984.50 and Other costs 600.00, not the 1,584.50 of the brief; with 6200 of the kind “expense”, as in the test here, it reads 1,584.50, 584.50 over. The group follows the kind the company gave the account and nothing else. When BILL-ACCOUNT-1 cures F2 the kind can be the right one. Result and cost of sales are the same either way. **Joined in BATCH-281: 0353 is `0368_ledger_account_kinds`.**

Branch `packet/BUDGET-GROUPS-1` from `packet/BATCH-277` 13bc904ac. Critical: money that is read; one migration (0353, provisional), one new read, no function stated again. No role, permission, account, ledger role or tax rule is new. No question is open.

## The groups: from the kind every account already has
| Group | Kinds of account |
|---|---|
| Income | revenue, discounts given |
| Cost of sales | cost of sales, price difference, stock differences |
| **Gross result** | Income less Cost of sales; only where there is a cost of sales |
| Operating expenses | expense, bank fees |
| Other income / Other costs | other income / other expense, rounding |
| **Result** | all income less all costs |
| Current assets, Fixed assets, **Assets** | every asset kind; equipment and its depreciation are fixed |
| Current liabilities, Loans, Equity, **Liabilities and equity** | their kinds; earnings not yet closed are equity |

A group without an account has no line. A kind added later falls under "other" of its own side, so no account is ever outside a sum.

## Exists and is reused / new
- **Reused:** the statement's rows carry the kind (`group`, 0187) and nobody used it; the budget and its words (`ledger-budget.ts`); the columns by shop (`ledger-result-read.ts`); exact whole cents.
- **New:** `ledger-groups.ts`, the one place that says which group an account is in and adds them up. The statement, the budget, the earlier period, the balance sheet, the report by shop and what the assistant reads all ask it.
- **New read, `platform.ledger_account_kinds`** (0353): the kind of each account of one company, behind the statement's own gate. Two readers lack it: the report by shop, and accounts that only have a budget. Not possible on the read: an account whose shops cancel out to 0.00 is on no statement.

## What changes
- **Statement and balance sheet:** the Type of an account is its group, accounts of one group stand together, and the table under it has a line for each group. "Revenue / Expenses / Net result" become "Income / … / Result".
- **Budget:** each group has its budget and its difference. A posted account without a budget counts with 0.00 and is named: "37.30 under budget; 23.10 without a budget (5200)". A group nobody budgeted still says "No budget"; one with a budget for some of the months is still not compared.
- **By shop:** a total for each group, in each column. Gross result and Result only for the whole company, as today: goods are not divided yet.
- **Withheld:** a sum with a figure in it that the reader may not see is not shown, nor any sum it is part of. No line of these pages is withheld today; ONE-SHOP-ROLE-1 will withhold costs on its own page and can use the same module.
- **PDF and file:** these statements have neither; the browser prints the page, and the lines are on it. A door to download them would be a new one and is not built.

## Doors and functions
`ledger-statement-read.ts` `statementTables`; `ledger-budget.ts` `compareBudget`, `totalCells`; `ledger-budget-read.ts` `budgetBeside`; `ledger-result-read.ts` `resultTables`; `ledger-report-read-model.ts` (asks the new read; `groups` among the assistant's facts). No page, query, release or prompt changes.

## Where neighbours meet
ONE-SHOP-ROLE-1 also takes 0353 and reads its own page. REPORT-OPENS-1: nothing shared.

## A company's own groups (Vehicles = fuel + repairs): not built, how it would be done
As the budget is: the company makes a record type of its own with two fields, account code and name of the group, and one part in Customize names it. `ledger-groups.ts` would then add those lines under the standard ones, from the same rows. An account in no own group stays only in its standard one.

## Controls
`test/evidence/BUDGET-GROUPS-1.expected-red.json`, six, each run red for its own reason and restored: `groups-every-account-in-its-sum`, `groups-kept-figure-kept`, `groups-kind-not-guessed`, `groups-budget-in-its-own-group`, `groups-kinds-books-right`, `groups-kinds-of-this-company`.
Older ones, repaired because they are about money (BUDGET-CHARTS-1): `budget-unknown-code-not-counted`, `budget-sum-says-what-has-none`, `budget-none-is-not-zero` point at the new text. Run red again with them: `budget-sum-with-a-partial-line-not-compared`, `budget-some-months-not-compared`, `budget-another-currency-not-compared`, `budget-cost-above-reads-over`. The static check of all is green.

## Older tests that read the new words
`company-budget` (unit and PostgreSQL), `ledger-result-read`, `ledger-statements`, `result-report` and its helper: “Revenue / Expense(s) / Net result” became the names of the groups, and “1 posted account has no budget” became “100.00 without a budget (6100)”. No figure in them changed.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16)
- **PostgreSQL, 0 failed, 0 skipped:** `statement-groups` 7 (new, 71 s), `company-budget` 8, `company-budget-limits` 8, `company-budget-clicks` 1, `ledger-statements` 4, `result-report` 13, `result-report-bill` 4, `result-report-clicks` 2, `result-report-speed` 3, `result-marks-goods` 1, `goods-marks-taken` 11, `batch-275-joined` 6, `price-difference-account` 1, `move-in-clicks` 1, `migrations` 10; `check-schema` green. The schema picture is made with `C.utf8`, as on the base.
- **Speed by shop** with the new read: 311 and 400 ms over 200,000 lines (the gate is 1,000).
- **Unit, compiler, integration:** the 338 files that load a changed module, 5,815 tests: 5,812 passed, 2 skipped as on the base, 1 red only because the tree was not committed at that moment (`record-import-task`; run again on the committed tree: 6 of 6). `apps/web` `surface-runtime-contract`: 93 of 93.
- **Architecture:** 451 of 457. The six need a real Docker or a user who is not root, for the orchestrator: `matrix pre-lock guard sweeps a planted stale PostgreSQL container`, `matrix pre-lock guard does not touch a concurrent lane container`, `matrix refuses to start when a recent planted container remains after lock acquisition`, `matrix lock and legacy-process waits fail busy at their bounded deadline`, `the matrix refuses to run when it cannot record its lease`, `the wrapper refuses when it cannot record its own lease`.
- Types, eslint and prettier on the touched files, `regen-shared --check`, `pack --check`: green.
- **Not verified:** hosted CI; the fresh-tenant picture; the unit files that load no changed module; a screen reader.

## Review: ACCEPT at `20a9b2c53`, no blocking point (`origin/claude/review-BUDGET-GROUPS-1`)
Only this record changed after it. For the join:
- **278:** conflicts only in derived files. **279 (RENT-STOPS-1):** `BUDGET-CHARTS-1.expected-red.json`, other entries: keep both sides.
- **280 (ONE-SHOP-ROLE-1):** both have 0353. If this one is renumbered, `groups-kinds-books-right` and `groups-kinds-of-this-company` name the file; make the schema picture again. Test owed there: who holds only “own result” gets null from `platform.ledger_account_kinds`.
- **Whoever first withholds a line of the balance sheet** must withhold both totals, Assets and Liabilities and equity: they are the same amount. Nobody can reach this today.

## Filed
- A budget for discounts given is entered below zero (-100.00), as before; 100.00 raises the budget of Income.
- The sentences above the report by shop still say “revenue” and “expenses” for all income and all costs.
- Of two companies with one budget currency nothing changes; the limit of one currency (BUDGET-CHARTS-1) stands.

## Test it yourself
1. Customize: a budget as in BUDGET-CHARTS-1; enter 500.00 for 5000 and 1,000.00 for 6000. Post 439.60 on 5000 and 23.10 on another account of the kind cost of sales.
2. Company page, “Income statement”, a whole month: “Cost of sales 462.70, 500.00, 37.30 under budget; 23.10 without a budget (5200)”. Then “Balance sheet”, and “By Shop” where the company names a kind.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/statement-groups.test.ts` (75 seconds).
