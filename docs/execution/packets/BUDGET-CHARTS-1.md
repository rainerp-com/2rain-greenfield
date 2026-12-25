# BUDGET-CHARTS-1 — A budget beside the income statement, and a chart on a company's own report

Status: BUILDING (design pushed; no question open)
CI tier: pending full
Branch `packet/BUDGET-CHARTS-1` from `origin/packet/BATCH-270` 50bda0f31. Reads only, but for budget rows a person adds.

## Design
**Exists.** Income statement: `db/migrations/0187_ledger_statements.sql`, laid out by `ledger-statement-read.ts:94` `statementTables`, read in `ledger-report-read-model.ts:399`. Reports: `declared-report.ts:239`, their outputs `schemas.ts:2514` (table, csv), page `runtime/declared-report.ts:336`, drawn by `component-registry.ts:10462` `groupedReportHtml`. Change kinds: `customization/src/change-kinds/`.
**Stopped branch BUDGET-1.** It put budget records into every company's release and stopped on the Books screen count. Company B would read something new, so its code is not taken. Its rules kept: exact cents, never posted, one company.

### 1. Budget
- A company builds its own record type (account code, month, amount) and says in Customize "this is our budget" (new kind `declareBudget`: entity, account, month, amount; or taken off again). Own type, company-owned, not a line, without stages (whether a draft counts would be a guess); no other field may be required.
- **Entered** with the type's ordinary form. **Pasted** on its list page: rows copied from a spreadsheet, either account, month, amount, or one column for each month. A check page shows every row first; "Add" uses the type's ordinary create right. A row that cannot be read for certain, or whose account and month already has a budget, is named and nothing is added.
- **Shown** on the income statement, after the actual figure: Budget and Difference, for each account and for Revenue, Expenses and Net result.

| | Actual | Budget | Difference |
| --- | --- | --- | --- |
| Income | 10,000.00 | 12,000.00 | -2,000.00, less income than budgeted |
| Cost | 900.00 | 800.00 | 100.00 over budget |
| Net result | 9,100.00 | 11,200.00 | -2,100.00, worse than budgeted |

- An account with a budget and no posting gets its row (0.00). A code that is no income or cost account is named with its amount and is not in the totals.
- **No column, and a sentence why:** the period is not whole months; only one record's postings are asked for; two rows for one account and month; more rows than can be read. **No column and no sentence:** no budget declared, no budget in the period, or the reader may not read the type or one of its three fields. Only the statement's own currency is compared.
- **Who.** The statement: as today. The budget: the type's own read, create, change and archive rights, which the company gives to its own roles. No new right.
- **Undo.** Archive a row; take the declaration off: the statement is as before, the rows stay.

### 2. Charts
- A company's own report gets one more choice in Customize: no chart, bars or a line, of one of its measures. It is a third output beside table and CSV.
- Drawn on the server as plain HTML and SVG from the groups the report has already read for this person, after the same checks. No second read, no script, no library.
- **Bars:** the 11 largest and "Other (n groups)" for the rest, so Bars add up to the report's total. A measure that cannot be added (average, minimum, maximum, distinct) has no Other: the text says how many groups are only in the table.
- **Line:** only for a report with one group that is a day, week or month; the latest 24, the rest said in words. A missing period breaks the line; nothing is made up.
- One chart for each currency. Every bar and point has its name and value as text, so colour carries nothing. The table stays; on a phone the chart stands above it.
- **Undo.** Choose "No chart". A report without one keeps its bytes.

**Out.** Budgets by record, department or quarter; copying last year; an approval step on a budget; a budget on the balance sheet; charts on built-in statements, stacked bars, export of a chart. No migration, permission, role, ledger role or account. Both kinds stay closed in the real sign-in.
