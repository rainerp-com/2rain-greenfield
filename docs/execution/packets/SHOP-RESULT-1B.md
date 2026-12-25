# SHOP-RESULT-1B — The report: the result of each shop, department or place

Status: BUILDING
CI tier: pending full
Branch `packet/SHOP-RESULT-1B` from `packet/SHOP-RESULT-1A` 4305e5548. Critical: money, company separation, permissions; one migration (0326, provisional), reads only. Design: SHOP-RESULT-1, slice 1b, whole. "Shop" is only an example: the company names its own kind. No question is open here, and no role, permission, account, ledger role, table or tax rule is new.

**For the orchestrator: `test/performance/page-budget.test.ts` is red on this base, and not by this packet.** @@BUDGET@@

## What a person gets
1. On the **income statement** a link "By Shop", one for each kind the company named, and only where it named one. It opens the same period with a column for each shop, "Not marked" and "Whole company". One kind at a time. More than 12: the 11 largest and "Others (n)".
2. **The bottom lines:** "Marked so far" under the shops, "Not marked" under that column, "Result" under the whole company only.
3. **Above the table:** since which day amounts name a shop; what is not marked; and what is not divided yet, each with its amount: goods, bank, assets, posting rules, steps between two companies.
4. **An amount opens the entries of its own column.** The whole opens the ledger, as on the statement.
5. A closed shop keeps its column and its name.
6. **Rights:** who reads the books of the company today, nobody else. Who may not read the list, or sees only their own records of it, gets the statement as it is and a sentence. A shop whose name one person may not read is summed under "Shops you may not see".

## How
- Two new functions and none stated again: `platform.ledger_result_page` and `platform.ledger_result_entries`, behind `ledger_report_access` and the right to read the list. The database asks for both rights itself, the page asks once more.
- The page is the income statement's own query with one more word in its address (`by`). So no release, query, prompt or page of a company without a kind changes, and none reads anything more.
- A report whose columns do not add up to the whole is not shown.
- The amount of a door that can name no shop yet is known by what the entry says of its origin (`reason_code`, `source_type_id`, the list of steps between companies), never by its account; one exception is the price difference on goods sent back, which its credit note books.

| Door that books income or cost | Column |
|---|---|
| Journal, invoice, bill, credit note, months, their undo | the mark they were booked with (1A), else "Not marked" |
| Goods, bank, assets, posting rules, two companies | "Not marked", and named above the table |

## Where the code differs from the design
- **Months are not in "not divided yet".** 1A gave them the mark of their paper; months without one are "Not marked".
- **The income statement has no print or spreadsheet of its own**, so this report has none: the browser prints the page.
- One period, not two beside each other: the design's table has one.
- Only the 30 largest shops are asked for by name. One beyond them that a person may not see stands in "Others", without a name.

## Speed (the gate: under 1,000 ms)
200,000 lines, 100,000 entries, two years, 20,000 sets, real tables and row rules, read through the gateway as a person, middle of five, on this 4-core machine: 4 shops 355 ms (the income statement itself 747), 60 shops 487 ms (1,173); one month of those books 273 and 639 ms; the entries of one column about 140 ms. The first plan took 1,150 ms and in one case ran into the limit of two seconds; the joins are now written so that a wrong guess of the planner cannot bring that back.

## Controls
`test/evidence/SHOP-RESULT-1B.expected-red.json`, seven, each run red for its declared reason and restored with the project's runner: `result-unmarked-stays`, `result-of-this-company`, `result-list-right`, `result-books-right`, `result-entries-of-their-column`, `result-own-records-only`, `result-adds-up-or-not-shown`. No older control names a changed text; the static check of all is green.

## Join
Migration 0326 and the PostgreSQL shards are provisional; no reader number is taken. Make `db/schema.snapshot.json` again after the join. Slices 2 and 3: when a door gets marks, its amounts leave the sentence by themselves; "Marked so far" becomes "Result" in `ledger-result-read.ts`.

## Gates
@@GATES@@

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/result-report.test.ts` (90 seconds): every amount of the brief, 1,000.00 / 600.00 / 50.00 / 1,650.00, and the mixed run.
2. In the local demo: name a kind (Customize, "Result by..."), issue an invoice for North, open the company, "Income statement", "By Shop", and click the amount under North.
