# SALES-TAX-T8 — the tax report, and its tie to the books, by bill date

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/SALES-TAX-T8` from `packet/BATCH-270` `50bda0f31`. Critical: money and rights. Reviewed once (REVISE at `8ed13c885`); round 2 answers it and nobody else has read round 2 yet. Every rate, name and number in the tests is invented (tax A 10 %, tax B 4 %). No new role, permission, ledger role, account or tax rule. Nothing is posted, filed or sent.

## What there is now
1. **"Tax report"** in the account menu: company, from, through. It opens on the current month and says so; where the books started later, on their first day. By the accounting date of each entry, which is the bill's date, also for a bill with a tax day of its own (the ruling).
2. **Per currency and tax:** sales with the tax, sales without it, tax on sales, tax on purchases to claim back, difference, tax on purchases not claimed. An invoice of 113.99 and a supplier bill of 57.00: A 10.00, 5.00, 5.00; B 4.00, 0.00, 4.00, and 2.00 not claimed. Entries by hand are not in the difference, and the page says so.
3. **Sales, all of them:** on documents with a tax answer, and on documents without tax settings (from before tax was turned on, or of a type without tax), with their count. 500.00 in January and 99.99 in February: 599.99 in all, 500.00 without tax settings. Never put under "Sales without this tax".
4. **The tie, for each tax account and currency:** tax stored with the bills + entered by hand + brought over, against every entry of the account. By hand 2.00: 10.00 + 2.00 = 12.00. One account for both taxes: 14.00. Each bill stands on the account its OWN entry used, a credit on that of its invoice.
5. **What does not tie is named, above the figures, on paper and in the file:** a stored tax that differs from the bill's lines, a tax line without that tax stored, a bill with tax or a void without its entry. Two wrong bills that cancel out are both named. A bill older than the books is no fault: named once, apart, with what can be done.
6. **Each figure opens its rows**, 50 a page, with the total of all; a bill opens its own page. **Print**, and a **CSV file** that holds every figure, name and sentence of the page. Over 500 rows behind one figure: refused in words for paper and file.
7. **"Your accountant decides":** which day counts, a void or a late bill after a return, sales at a rate of 0, tax on a supplier's bill that is not paid. Page, print and file say what the program does and that it may not be what the return needs. They say when they were made.
8. Issued documents without an entry are counted and listed (`readPostingCoverage`).

## Who may read it
Who may open the ledger reports of that company, "Read posted books" (the owner's yes of 24 December): the engine right AND the permission of the application's own trial balance, both in this company. Asked in the database before the read and again after it, and by the menu. **Round 1 asked only the engine right, which also comes with closing the books and with entries between companies; what this record said then was not true.** A document the person may not open keeps its amount and loses its name. Without the right: no entry, and 404 for page, print and file.
**Closed in the real sign-in:** `pilot-composition-root.ts` does not compose it. A company without tax on a type of document sees nothing new and pays no read for it.

## Migration 0304 (provisional; T4A and T7A use the number too)
Five functions that only read: `tax_report_page`, `tax_report_access`, `tax_report_offered` and two inner ones. No table; no older function restated. Undo: take the commits out.

## Limits, measured with copies of an issued bill, documents included
- 10,000 tax lines, so 5,000 bills of two taxes: the report in 0.5 s, each figure in 0.3 to 0.6 s. "Sales without this tax" did not open at that size before round 2.
- 20,000 bills: refused in 0.2 s with the longest period that works, and that one opens. A busy quarter is then added up by hand from its months.
- Paper or a file of 500 documents: 2.2 s.

## For the join and the other lanes
- **T7A, needs an owner at the join:** tax claimed back by hand must get its own column before a company uses the report. Field to read: `ledger_hand_tax_lines.tax_use` = `claimedBack` for (`entry_id`, `line_number`), the tax in `ledger_lines.qualifier`; a scheduled reversal means what the entry in `reverses_entry_id` meant. Until then such a line stands under "Entered by hand" and still ties. A credit booked on another account than its bill's cannot be found here: T7A must refuse it.
- **T10:** by reading, a bill carried in at the start with stored tax and voided later is named as "holds -10.00, but the books hold 0.00". Not tested.
- T4A: nothing. T5: an exempt line stands under "Sales without this tax".
- `db/schema.snapshot.json` on the base lacked what joins of BATCH-270 had added; it was written here from all 304 migrations, in `en_US` order, so its difference is larger than this packet. `golden-renders.json`: only the name of the stylesheet changed.

## Controls (`test/evidence/SALES-TAX-T8.expected-red.json`)
28, each run red and restored here. B1: `t8-ledger-reports-right`, `t8-engine-right`, `t8-menu-right`, `t8-right-ended`, `t8-name-withheld`, `t8-one-company`. B2: `t8-without-tax-settings`. B3: `t8-file-holds-the-sales`, `t8-sheet-says-it`, `t8-minus-stays-a-number`. B4: `t8-accountant-decides`. Size: `t8-never-a-part`, `t8-longest-that-works`, `t8-whole-or-refused`. Money: `t8-claimed-not-all`, `t8-hand-not-collected`, `t8-hand-stands-apart`, `t8-own-account`, `t8-currencies-apart`, `t8-void-is-a-minus`, `t8-credit-is-a-minus`, `t8-credit-from-before-tax`, `t8-not-netted`, `t8-without-entry-named`, `t8-without-stored-tax-named`, `t8-early-named`. Others: `t8-print-says-it`, `t8-closed-in-the-real-sign-in`.

## Gates (sandbox PostgreSQL 16, Node 22.22.2, on the code of round 2)
- PostgreSQL, none red: `tax-report` 14 cases, `tax-report-rights` 7, `tax-report-size` 3, `tax-report-credits` 3, `tax-report-clicks` 6 (Chrome, phone and small tablet too), `sales-tax-clicks` 13, `page-budget` (no ceiling moved). On round 1: `staff-customize-page`, `ledger-posting-coverage`, `open-accounts`.
- `tax-report-page` 11 unit cases; the unit files that touch the changed web and composition files: 622 cases, one red, `learn-tour.test.ts`. It is red on the base as well: buttons of other packets are missing from its list, and only this page's "Show" is added here.
- Architecture files: 430 green, 6 red, the six that need Docker or a user that is not root (BATCH-265 names them). `surface-data-binding` 172.
- Typecheck, eslint and prettier on touched files, `check:schema` (304 migrations), `check:boundaries`, `check:app-release`, `regen-shared --check`, `pack-postgres-shards --check`, `expected-red validate`. `company-rule-pins.json` and the shipped release did not move.

## Not verified
- No supplier bill entered through a page (T7A): here it is declared by an owner's change members and issued by the engine. A row for each rate, as the review suggests, is not built.
- When a change that turned tax on is rolled back the menu entry goes; the address still reads the older bills.
- `check:reachability`, `check:language-coverage`, the Playwright specs of `apps/web/test/browser` and the daily and full suites ran nowhere here.

## Test it yourself
Start the local demo as Manager with tax on an invoice type (SALES-TAX-T2 and T3A say how) and issue one bill. Circle at the top right, "Tax report", company and days, "Show": read "agrees with the tax accounts in the books", press a figure, then the bill; go back, "Print", "Export CSV". Or run `node --import tsx --test test/postgres/tax-report-clicks.test.ts` (2 minutes): it clicks all this, then plants a fault in the books and reads its name on the page.
