# SHOP-RESULT-1B — The report: the result of each shop, department or place

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51950247267
Branch `packet/SHOP-RESULT-1B` from `packet/SHOP-RESULT-1A` 4305e5548. Critical: money, company separation, permissions; one migration (0327; 0326 in the lane), reads only. Design: SHOP-RESULT-1, slice 1b, whole. "Shop" is only an example: the company names its own kind. No question is open here, and no role, permission, account, ledger role, table or tax rule is new. Code review ACCEPT at `4cd59cf47`; joined in BATCH-275.

**Page budget: not this packet's.** `test/performance/page-budget.test.ts` is red on this base (nine pages, 2 to 4 statements over their ceiling), the same with and without this packet: it came with the base. packet/BATCH-272 cured it after this base was cut and names the cause (the menu asked `stock_parts_shown` on every page). It is not merged here; no ceiling was moved.

## Round 2: the code review (REVISE at 967968150, `origin/claude/review-SHOP-RESULT-1B`)
- **B1, cured in 0327, in place.** The page ranked the shops over all currencies, an opened amount again over its own. So "Others" could open other shops with another sum (6.00 behind 39.00), or nothing. The ranking now reads every currency of the period; the currency asked for limits the rows and the notes only. A shop without an amount in that currency shows 0.00.
- Test: fourteen shops in CAD and USD, the order turned round, and EUR for one shop among the others: every amount is opened, from the page of all currencies and from each one alone. Red before the cure. One control.
- **Filed, taken along:** the sentence for a period before the first mark says "in this period or before it"; the browser test's title no longer claims a count of reads; the page budget, above.
- **Filed, needs no change:** a journal by hand or a posting rule on the price difference account called goods. Neither can book there (`ledger.originClaimRequired`, 0251); the comment says so now and a test tries the journal.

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
200,000 lines, 100,000 entries, two years, 20,000 sets, real tables and row rules, read through the gateway as a person, middle of five, on this 4-core machine:

| | Income statement | By shop | One month of it | Entries of a column |
|---|---|---|---|---|
| 4 shops, marked from the first day | 520 ms | 272 ms | 193 ms | 117 ms |
| 60 shops, marked in the last tenth only | 844 ms | 333 ms | 448 ms | 104 ms |

The first text took 1,149 ms, and once ran into the limit of two seconds; the joins are now written so that a wrong guess of the planner cannot bring that back. The lines are put into the tables directly, because writing them one by one would take an hour.

## Controls
`test/evidence/SHOP-RESULT-1B.expected-red.json`, eight, each run red for its declared reason and restored with the project's runner: `result-unmarked-stays`, `result-of-this-company`, `result-list-right`, `result-books-right`, `result-entries-of-their-column`, `result-own-records-only`, `result-adds-up-or-not-shown`, and of round 2 `result-same-columns-in-every-currency`. Run again in round 2: that one, `result-entries-of-their-column` (the new test is one more it kills) and `result-unmarked-stays`. No older control names a changed text; the static check of all is green.

## Join
Migration 0327 and the PostgreSQL shards are provisional; no reader number is taken. Make `db/schema.snapshot.json` and the fresh-tenant picture again after the join (the second was not made here, as in 1A). Slices 2 and 3: when a door gets marks, its amounts leave the sentence by themselves; "Marked so far" becomes "Result" in `ledger-result-read.ts`.

## Gates
Sandbox, Node 22.22.2, PostgreSQL 16, en_US.UTF-8.
- New: `result-report` 13, `-bill` 4, `-clicks` 2 (a real browser, 1280 and 390 wide, and a company without a kind), `-speed` 3, unit `ledger-result-read` 5 (with the tests that hold them); `result-marks-goods` 1 now asks the report for a real price difference of 2.00. In the mixed run the whole equals the income statement after every step.
- In the brief's table a delivery and the bank fee are booked by calling the one writer with the provenance their own functions give it; invoices, credits, bills, months and journals are confirmed as a person does it.
- Around it, all green: `ledger-statements`, `ledger-report-reads`, `ledger-dimensions`, `company-budget` (3 files), `open-accounts`, `migrations`, `result-marks-*` (4), `job-months-*` (2).
- Unit, compiler, web and integration files, run in parts because the first run met my limit of an hour. Red, and red on the base too: `surface-runtime-contract` 1, `customization-two-stage-draft` 1, `declare-held-money-customize` 1, `link-set-later` 1, `new-change-kind` 1, `part-pairs` 1. The two compile time tests failed on the busy machine and are green alone (12 of 12).
- Architecture: 447 of 455; the 8 are the same on the base and need a real Docker or a user who is not root (`dependency-boundaries`, `repository-hygiene`, `test-lock-observability`).
- Typecheck, eslint, prettier, boundaries, app release, schema check, `regen-shared --check`, static check of all 7,742 controls: green.
- **Round 2, run again:** `result-report` 13, `-bill` 4, `-clicks` 2, `-speed` 3 (by shop 332 and 458 ms, its last month 244 and 582, entries 146 and 138), `result-marks-goods` 1, unit `ledger-result-read` 5, `expected-red-live-target`; typecheck, production build, eslint whole, prettier on touched files, schema check, `regen-shared --check`, static check of all controls: green. Not run again: the other lines of this list.

**Not verified:** full CI; `check:language-coverage` (it needs a CI run); the fresh-tenant picture; speed on GitHub's machines.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/result-report.test.ts` (90 seconds): every amount of the brief, 1,000.00 / 600.00 / 50.00 / 1,650.00, and the mixed run.
2. In the local demo: name a kind (Customize, "Result by..."), issue an invoice for North, open the company, "Income statement", "By Shop", and click the amount under North.
