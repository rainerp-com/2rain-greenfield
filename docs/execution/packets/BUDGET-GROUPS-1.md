# BUDGET-GROUPS-1 — A line for each group of accounts in the statements, the budget and the report by shop

Status: BUILDING
CI tier: pending full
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
