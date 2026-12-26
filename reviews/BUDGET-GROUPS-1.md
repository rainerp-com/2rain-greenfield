Verdict: ACCEPT
20a9b2c53e9be959819bbbec718c6de284becb62

Code review of BUDGET-GROUPS-1 against its base 13bc904ac. Read by `git show/diff/grep` only; no test was run. No blocking point.

## What was traced
- **Sums and signs.** Whole minor units as BigInt, never a floating number (`ledger-groups.ts:125-160`). The rows of `ledger_statement_page` (0187) carry each account in the natural sign of its class, so discounts given lower Income, a credit note lowers a cost, and accumulated depreciation lowers Fixed assets. Result = both incomes less the three cost groups, which is the old `net`. A kind the list does not know falls to the "other" group of its class, so no account is outside a sum. More than 500 accounts gives "narrow" and never a part, so the groups always add up the whole statement.
- **Better and worse.** `differenceWords` (`ledger-budget.ts:329`): costs under is "under budget", costs over is "over budget"; income below plan is "less income", Gross result and Result below plan are "worse". The brief's amounts are right: 462.70 / 500.00 / 37.30 under; 1,584.50 / 1,000.00 / 584.50 over; 3,140.80 / 4,000.00 / -859.20.
- **Accounts without a budget** count with 0.00 in the group and are named with their amount; income and costs are told apart on Gross result and Result. A group nobody budgeted says "No budget". Gross result and Result are compared only when both sides have a budget. A group with a budget for some of the months only is not compared.
- **An account that only has a budget** gets its kind from the new read. When the kinds cannot be read the budget is not shown and says so; the posted figures stay.
- **Earlier period, balance sheet, by shop, assistant.** One function gives all sums. The balance sheet still shows the ledger's own Difference. By shop each group has a sum in each column, and Gross result and Result stand only for the whole company, on the page and in the assistant's facts.
- **PDF and file.** Checked: the CSV and PDF doors of the web app serve lists, grouped reports and the tax report. The statements never had one, so there is nothing that could differ.

## Can a reader work out an account that is kept from them?
Not today. The statement, the balance sheet and the report by shop have one gate, `ledger_report_access`: a reader gets every account or nothing. The budget is read whole or not at all (`readsWholeBudget`; a withheld value of any row gives no budget). By shop the groups add nothing to what "... you may not see" already told. `ledger_account_kinds` has the same gate and the same company wall, and tells only account ID and kind.
In the module itself a withheld amount makes its group, Gross result and Result withheld, also in "Change" and beside the budget. One gap for later stands under Join.

## Tests owed
- Lane: none.
- Join 280: a person who holds only "own result" calls `platform.ledger_account_kinds` and gets null.

## Join notes
- **278 (LINK-SET-LATER-S3, LOST-SAYS-1):** no product file in common. Conflicts only in `ci.yml`, `package.json`, `reachability-producers.ts` and the `CLASSIFIED` number.
- **279 (RENT-STOPS-1):** both change `test/evidence/BUDGET-CHARTS-1.expected-red.json`, in different entries. Keep both: the three entries of this lane, and the new migration name of `chart-closed-in-the-database`.
- **280 (ONE-SHOP-ROLE-1):** both have migration 0353. One is renumbered; if it is this one, the controls `groups-kinds-books-right` and `groups-kinds-of-this-company` name the file. Schema picture again. The own-result page reads its own functions and must not be moved onto the statement's read.
- **Whoever first withholds a line of the balance sheet:** "Assets" would be withheld, but "Liabilities and equity" is the same amount, and less the other assets it is the withheld account. Then withhold both totals (`ledger-groups.ts:94-115`). Nobody can reach this today.

## Filed
- A budget for an account of discounts has to be entered below zero (-100.00); 100.00 raises the budget of Income. It was so before (BUDGET-CHARTS-1), and the line of the account shows it.
- The words "Withheld: a line of it is not yours to see" can only be met by a test now.
- Record: "waits for its one full review" is answered by this file.
