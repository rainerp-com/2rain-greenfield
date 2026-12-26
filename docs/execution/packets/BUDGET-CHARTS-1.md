# BUDGET-CHARTS-1 — A budget beside the income statement, and a chart on a company's own report

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51870310147
Branch `packet/BUDGET-CHARTS-1` from `origin/packet/BATCH-270` 50bda0f31. Critical by content: rights, and one migration that closes a part. No question open. Nothing posts or sends.

## Start (exists / missing / slice)
- **Exists.** The income statement (`0187_ledger_statements.sql`, `ledger-statement-read.ts`), and a company's own reports with table and CSV (`declared-report.ts`, `component-registry.ts` `groupedReportHtml`).
- **The stopped branch BUDGET-1** put budgets into every company's release and stopped on the Books screen count. Company B would read something new, so its code is not taken; its rules are: exact cents, never posted, one company.
- **Slice.** Two parts one company adds in Customize; an application without them compiles to the same bytes.

## Claims: budget
1. **A company names its own record type as its budget** (kind `declareBudget`): a row is an account code, a month and an amount in one fixed currency. Own type, of one company, no lines, no stages, nothing else required; one budget at a time.
2. **The income statement shows Budget and Difference** for whole months:

| | Actual | Budget | Difference |
| --- | --- | --- | --- |
| Income | 10,000.00 | 12,000.00 | -2,000.00, less income than budgeted |
| Cost | 900.00 | 800.00 | 100.00 over budget |
| Net result | 9,100.00 | 11,200.00 | -2,100.00, worse than budgeted |

3. **Nothing incomplete is compared.** A budget for 3 of 6 months reads "3000.00 for 3 of 6 months" and "Not compared: no budget for …", and so do the sums it is part of. What nobody budgeted reads "No budget", never 0.00; a sum names how many posted accounts have none. The page says to enter 0 for a month in which nothing is planned.
4. **It says why where it shows no figure:** two rows for one account and month, a period that is not whole months, one record's postings, a code that is no income or cost account, rows without a month or amount, too many rows (5,000), a budget that could not be read.
5. **The statement never depends on it.** The budget is read afterwards, in 2 seconds of its own; whatever fails, the posted figures stand.
6. **Rights are the type's own:** who may not read all rows and all three fields sees no column, no sentence, and leaves no "denied" behind. No new right.
7. **Pasting** (link on the budget's list): three columns, or one column for each month. A check page shows every row before anything is stored. What can be read two ways (1,200; Jan-27) is asked or refused; nothing is rounded or converted; a stored month is named with its amount, and so is a cell that is empty or “-”. "In the budget now" is counted from what is stored after the press.
8. **Undo.** Archive a row; take the budget off: the statement is as before and the rows stay.

## Claims: chart
9. **A report can have bars or a line** of one of its measures, chosen in Customize, beside its table. It is drawn from the groups the report has read for this person, after the same checks: no second read, script or library. No table, no chart.
10. **Bars:** the 11 largest (over time the latest whole months that fit) by name and the rest as "Other", to the cent of the report's total. An average has no Other; the page says so. **Line:** one group by day, week or month, the latest 24; it stops where there is nothing.
11. One colour; every bar has name and figure as text, and a line names its first, last, highest and lowest point. Currencies stay apart. On a phone the chart stands above the table.
12. **Closed in the real sign-in** until opened by name, in the worker's list and in SQL, also where reports are open. `declareBudget` is closed too.

## Review round 1 (REVISE), answered
All four blocking points were true. 1: claims 3 and 4. 2: claim 3; the unit test that expected the wrong words is corrected. 3: claim 7. 4: claim 12 (migration 0305). Of the smaller ones all are done but 10, which is a limit below. The clicked line found one more: beside a lone point the page did not say why the line stops. The width check found another: the statement was wider than a phone, so a compared one reads as names and values there.

**Round 2: ACCEPT** with four small points, all done: enter 0, the “-” cells, the count near 5,000 rows, whole months in bars. The limit of one currency is named below.

## Customer B (`company-rule-pins.json`), both texts compared with 50bda0f31
Release, assistant's prompt and approver's text: the same bytes. New are only an empty list `budgetOffers`, the schema and sentence of `declareBudget` and its name in the list of kinds, and the output `chart` in the schema and sentence of a report. Nothing is gone.

## For the join
- **Migration 0305** (0304 on its branch) restates `staff_member_closed_part` from its last text (0302) with two rows; three controls (BATCH-266, BATCH-268) point at it now. In `schema.snapshot.json` only that function changed: the base's picture lacks 0294 to 0303, which is the batch's to make again.
- **Readers** 227 (budget) and 228 (chart), provisional. **Shards** 487 and 488. `part-pairs.json`: the budget goes with every other part; pairs of other lanes that were open on this base were answered too, so take the batch's file and run the generator again.
- `role-reads.ts`: hiding one of the three fields hides the budget; "own records only" on the type is refused, in either order.

## Limits
- **One budget in one currency for the application:** with a CAD and a USD company only one can compare.
- 5,000 rows are read. Where the three fields may be empty, rows of all years count towards that; where they must be filled in, only those from the period on.
- Not by quarter, department or record; no copy of last year; no approval step on a budget. The check page cannot say that an account code is unknown; the statement does.
- At most 300 amounts in one paste. English month names. No chart on built-in statements, no stacked bars, no export of a chart.
- Two people who paste the same month at the same moment can both store it; the statement then shows no budget and names it.

## Controls
38 in `test/evidence/BUDGET-CHARTS-1.expected-red.json`: 18 for the budget, 11 for pasting, 9 for the chart. Each was broken in a separate copy, went red for its own reason and was restored; so were the three older ones that point at 0304.

## Gates (own runs, 25 December, PostgreSQL 16, Node 22.22.2, the machine's Chromium)
- **Static:** typecheck, eslint and prettier on the changed files, `regen-shared --check`, shard packing, language coverage, boundaries, `check:app-release`, `check:demo-release`: passed.
- **PostgreSQL, own files, on the final code:** `company-budget` 8, `-limits` 8 (2,000 rows in about 0.5 s; a locked table; 6,000 rows), `-clicks` 1, `report-chart-clicks` 1: all passed. **Clicked:** the owner names the budget, a person pastes, adds and reads the statement at phone width; bars and a line from Customize to the page, bars on a phone, and a person without the field sees neither chart nor table.
- **PostgreSQL, neighbours:** `ledger-statements`, `ledger-report-reads`, `report-admission`, `-reader-bounds`, `-read-only`, `-v2-provider`, `-pivot-provider`, `report-analysis`, `-analysis-reader`, `-company-reader-bytes`, `-company-reader-invoice-report`, `link-grouped-views`, `role-reads`, `staff-open-kinds`, `staff-open-sets`: all passed. `migrations` is 10 of 10 with the schema picture made whole; with the base's stale one 3 fail.
- **Unit, architecture, compiler:** 235 files that load a changed module. Red are four, and not from this packet: `learn-tour` (buttons of other lanes) and `part-pairs` (their pairs and words), both red on 50bda0f31 too; `dependency-boundaries` 3 and `repository-hygiene` 1, which need a real Docker.
- **Not verified:** hosted CI; the other unit files; `test-lock-observability` and `performance-budget` (they need an idle machine or Docker); a real model; a screen reader.

## Test it yourself
1. In the demo, Customize: add a type "Budget row" with Account (text), Month (date), Amount (money, CAD), all required; then "Budget: use it as the budget".
2. Open its list, "Paste rows", paste `4000`, `2026-04`, `12,000.00` from a spreadsheet, check, add. Run the income statement for April.
3. On a type of yours, Customize, "Add report": group, tick a sum, choose Bars. Approve, publish, open it, also on a phone.
4. `node --import tsx --test test/unit/company-budget.test.ts test/unit/budget-paste.test.ts test/unit/report-chart.test.ts`
